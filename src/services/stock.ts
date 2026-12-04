import { db, AppError } from './db'
import { getSettings } from './settings'
import type { MovementType, ReceiptLine } from '../types'
import { round3 } from '../lib/money'
import type { Range } from '../lib/date'

export function averageCost(oldStock: number, oldCost: number, qty: number, cost: number) {
  if (oldStock <= 0) return cost
  return Math.round((oldStock * oldCost + qty * cost) / (oldStock + qty))
}

const check = (lines: { qty: number }[], allowZero = false) => {
  if (!lines.length) throw new AppError('ยังไม่มีรายการ')
  if (lines.some((l) => !(allowZero ? l.qty >= 0 : l.qty > 0))) throw new AppError('จำนวนไม่ถูกต้อง')
}

/** qty = จำนวนหน่วยบรรจุ, unitQty = หน่วยย่อยต่อบรรจุ, unitCost = ทุนต่อหน่วยบรรจุ (สตางค์) */
export function receiveStock(lines: ReceiptLine[], supplier = '', note = '') {
  check(lines)
  return db.transaction('rw', db.products, db.stockMovements, db.stockReceipts, async () => {
    const now = Date.now()
    const refId = await db.stockReceipts.add({ createdAt: now, supplier, note, lines })
    for (const l of lines) {
      const p = await db.products.get(l.productId)
      if (!p) throw new AppError('ไม่พบสินค้า')
      const base = round3(l.qty * l.unitQty)
      const unitCost = l.unitCost === undefined ? p.cost : Math.round(l.unitCost / l.unitQty)
      const cost = l.unitCost === undefined ? p.cost : averageCost(p.stock, p.cost, base, l.unitCost / l.unitQty)
      const balance = round3(p.stock + base)
      await db.products.update(l.productId, { stock: balance, cost: Math.round(cost), updatedAt: now })
      await db.stockMovements.add({ productId: l.productId, type: 'IN', createdAt: now, refId, qty: base, unitCost, balanceAfter: balance, reason: supplier || 'รับเข้า', note: `${l.qty} ${l.unitName}${note ? ` · ${note}` : ''}` })
    }
    return refId
  })
}

export function issueStock(lines: ReceiptLine[], reason: string, note = '') {
  check(lines)
  return db.transaction('rw', db.products, db.stockMovements, db.settings, async () => {
    const { allowNegative } = await getSettings()
    const now = Date.now()
    for (const l of lines) {
      const p = await db.products.get(l.productId)
      if (!p) throw new AppError('ไม่พบสินค้า')
      const base = round3(l.qty * l.unitQty)
      const balance = round3(p.stock - base)
      if (balance < 0 && !allowNegative) throw new AppError(`สต็อก "${p.name}" ไม่พอ (เหลือ ${p.stock} ${p.baseUnit})`)
      await db.products.update(l.productId, { stock: balance, updatedAt: now })
      await db.stockMovements.add({ productId: l.productId, type: 'OUT', createdAt: now, qty: -base, unitCost: p.cost, balanceAfter: balance, reason, note })
    }
  })
}

/** ตรวจนับ: counted = ยอดที่นับได้ (หน่วยย่อย) */
export function adjustStock(counts: { productId: number; qty: number }[], note = '') {
  check(counts, true)
  return db.transaction('rw', db.products, db.stockMovements, async () => {
    const now = Date.now()
    for (const c of counts) {
      const p = await db.products.get(c.productId)
      if (!p) throw new AppError('ไม่พบสินค้า')
      const diff = round3(c.qty - p.stock)
      if (!diff) continue
      await db.products.update(c.productId, { stock: round3(c.qty), updatedAt: now })
      await db.stockMovements.add({ productId: c.productId, type: 'ADJUST', createdAt: now, qty: diff, unitCost: p.cost, balanceAfter: round3(c.qty), reason: 'ตรวจนับ', note })
    }
  })
}

export function listMovements(f: { productId?: number; type?: MovementType; range?: Range; limit?: number }) {
  const r = f.range ?? { from: 0, to: Number.MAX_SAFE_INTEGER }
  const base = f.productId
    ? db.stockMovements.where('[productId+createdAt]').between([f.productId, r.from], [f.productId, r.to], true, false)
    : db.stockMovements.where('createdAt').between(r.from, r.to, true, false)
  const c = base.reverse().filter((m) => !f.type || m.type === f.type)
  return f.limit ? c.limit(f.limit).toArray() : c.toArray()
}

/** ยอดขายสุทธิ (หน่วยย่อย) ต่อสินค้าในช่วงเวลา — ไม่มีข้อมูลต้นทุน */
export async function soldSince(from: number, to = Number.MAX_SAFE_INTEGER) {
  const sold: Record<number, number> = {}
  for (const m of await listMovements({ range: { from, to } })) {
    if (m.type === 'SALE' || m.type === 'VOID_RETURN') sold[m.productId] = round3((sold[m.productId] ?? 0) - m.qty)
  }
  const first = await db.sales.orderBy('createdAt').first()
  return { sold, firstSaleAt: first?.createdAt }
}
