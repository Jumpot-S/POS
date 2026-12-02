import { db, AppError } from './db'
import { getSettings } from './settings'
import type { Cart, HeldBill, Payment, Sale, SaleItem } from '../types'
import { lineTotal, totals } from '../lib/calc'
import { dayKey, type Range } from '../lib/date'
import { round3 } from '../lib/money'

export const receiptNumber = (prefix: string, at: number, n: number) =>
  `${prefix}-${dayKey(at).slice(2).replace(/-/g, '')}-${String(n).padStart(4, '0')}`

export function createSale(cart: Cart, payments: Payment[], cashReceived: number, now = Date.now()): Promise<Sale> {
  return db.transaction('rw', [db.sales, db.products, db.stockMovements, db.counters, db.settings], async () => {
    const s = await getSettings()
    if (!cart.lines.length) throw new AppError('ยังไม่มีสินค้าในตะกร้า')
    if (cart.lines.some((l) => !(l.qty > 0))) throw new AppError('จำนวนสินค้าต้องมากกว่า 0')
    const t = totals(cart, s.vatMode)
    if (payments.reduce((a, p) => a + p.amount, 0) !== t.total) throw new AppError('ยอดชำระไม่ตรงกับยอดสุทธิ')
    const cashDue = payments.filter((p) => p.method === 'cash').reduce((a, p) => a + p.amount, 0)
    if (cashReceived < cashDue) throw new AppError('เงินที่รับน้อยกว่ายอดที่ต้องชำระ')

    const key = `receipt:${dayKey(now)}`
    let n = ((await db.counters.get(key))?.value ?? 0) + 1
    let receiptNo = receiptNumber(s.prefix, now, n)
    while (await db.sales.where('receiptNo').equals(receiptNo).count()) receiptNo = receiptNumber(s.prefix, now, ++n)
    await db.counters.put({ key, value: n })

    const items: SaleItem[] = []
    const moves: { productId: number; baseQty: number; unitCost: number; balanceAfter: number }[] = []
    for (const l of cart.lines) {
      const baseQty = round3(l.qty * l.unitQty)
      let unitCost = 0
      if (l.productId !== null) {
        const p = await db.products.get(l.productId)
        if (!p) throw new AppError(`ไม่พบสินค้า "${l.name}" กรุณาลบออกจากตะกร้า`)
        const balance = round3(p.stock - baseQty)
        if (balance < 0 && !s.allowNegative) throw new AppError(`สต็อก "${p.name}" ไม่พอ (เหลือ ${p.stock} ${p.baseUnit})`)
        unitCost = p.cost
        await db.products.update(l.productId, { stock: balance, updatedAt: now })
        moves.push({ productId: l.productId, baseQty, unitCost, balanceAfter: balance })
      }
      items.push({ productId: l.productId, name: l.name, unitLabel: l.unitLabel, qty: l.qty, baseQty, unitPrice: l.unitPrice, unitCost, discount: l.discount, lineTotal: lineTotal(l) })
    }
    const sale: Sale = { receiptNo, createdAt: now, status: 'paid', items, ...t, payments: payments.filter((p) => p.amount > 0), cashReceived, change: cashReceived - cashDue }
    sale.id = await db.sales.add(sale)
    await db.stockMovements.bulkAdd(moves.map((m) => ({ productId: m.productId, type: 'SALE' as const, createdAt: now, refId: sale.id, qty: -m.baseQty, unitCost: m.unitCost, balanceAfter: m.balanceAfter, reason: receiptNo })))
    return sale
  })
}

export function voidSale(id: number, reason: string) {
  if (!reason.trim()) throw new AppError('กรุณาใส่เหตุผลที่ยกเลิก')
  return db.transaction('rw', db.sales, db.products, db.stockMovements, async () => {
    const sale = await db.sales.get(id)
    if (!sale) throw new AppError('ไม่พบบิล')
    if (sale.status === 'void') throw new AppError('บิลนี้ถูกยกเลิกแล้ว')
    const now = Date.now()
    for (const it of sale.items) {
      if (it.productId === null) continue
      const p = await db.products.get(it.productId)
      if (!p) continue
      const balance = round3(p.stock + it.baseQty)
      await db.products.update(it.productId, { stock: balance, updatedAt: now })
      await db.stockMovements.add({ productId: it.productId, type: 'VOID_RETURN', createdAt: now, refId: id, qty: it.baseQty, unitCost: it.unitCost, balanceAfter: balance, reason: reason.trim(), note: sale.receiptNo })
    }
    await db.sales.update(id, { status: 'void', voidReason: reason.trim(), voidedAt: now })
  })
}

export const getSale = (id: number) => db.sales.get(id)
export const salesBetween = (r: Range) => db.sales.where('createdAt').between(r.from, r.to, true, false).toArray()
export async function searchSales(q: string, range?: Range) {
  const s = q.trim().toLowerCase()
  const coll = range ? db.sales.where('createdAt').between(range.from, range.to, true, false) : db.sales.orderBy('createdAt')
  const rows = coll.reverse()
  return s ? rows.filter((x) => x.receiptNo.toLowerCase().includes(s)).limit(200).toArray() : rows.limit(200).toArray()
}

export const listHeld = () => db.heldBills.orderBy('createdAt').toArray()
export const holdBill = (b: HeldBill) => db.heldBills.add(b)
export const removeHeld = (id: number) => db.heldBills.delete(id)
