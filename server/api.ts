// รายการคำสั่งที่เครื่องลูกเรียกได้ พร้อมตรวจสิทธิ์
import type { DatabaseSync } from 'node:sqlite'
import { AppError, db } from './db'
import type { createAuth, User } from './auth'
import * as products from '../src/services/products'
import * as sales from '../src/services/sales'
import * as stock from '../src/services/stock'
import * as reports from '../src/services/reports'
import * as settings from '../src/services/settings'
import * as backup from '../src/services/backup'
import * as seed from '../src/services/seed'
import * as excel from '../src/services/excel'
import { packPrice } from '../src/lib/units'
import type { Cart, Payment, Product, Sale, Settings } from '../src/types'

type Handler = (args: any[], user: User) => unknown
interface Method { owner?: boolean; write?: boolean; backupFirst?: boolean; run: Handler }

const isInt = (n: unknown) => Number.isInteger(n) && (n as number) >= 0

/** ไม่เชื่อราคา/หน่วยจากเครื่องลูก: ตรวจกับข้อมูลบนเครื่องกลาง */
async function checkCart(cart: Cart): Promise<Cart> {
  if (!cart || !Array.isArray(cart.lines)) throw new AppError('ข้อมูลตะกร้าไม่ถูกต้อง')
  const lines = []
  for (const l of cart.lines) {
    if (!(Number.isFinite(l.qty) && l.qty > 0) || !isInt(l.unitPrice) || !isInt(l.discount)) throw new AppError('จำนวนหรือราคาไม่ถูกต้อง')
    if (l.productId === null) { lines.push({ ...l, unitQty: 1 }); continue }
    const p: Product | undefined = await db.products.get(l.productId)
    if (!p) throw new AppError(`ไม่พบสินค้า "${l.name}" กรุณาลบออกจากตะกร้า`)
    if (!p.active) throw new AppError(`"${p.name}" ปิดขายแล้ว`)
    const pack = p.packUnits.find((u) => u.name === l.unitLabel)
    if (!pack && l.unitLabel !== p.baseUnit) throw new AppError(`หน่วยของ "${p.name}" เปลี่ยนแล้ว กรุณาลบแล้วใส่ใหม่`)
    if ((pack ? packPrice(p, pack) : p.price) !== l.unitPrice) throw new AppError(`ราคา "${p.name}" เปลี่ยนแล้ว กรุณาลบแล้วใส่ใหม่`)
    lines.push({ ...l, name: p.name, unitQty: pack?.qty ?? 1 })
  }
  const value = Number(cart.discountValue)
  if (!(Number.isFinite(value) && value >= 0)) throw new AppError('ส่วนลดไม่ถูกต้อง')
  return { lines, discountType: cart.discountType === 'percent' ? 'percent' : 'baht', discountValue: value }
}

/** พนักงานไม่เห็นต้นทุน */
const hideProduct = (p: Product | undefined, u: User) => (p && u.role !== 'owner' ? { ...p, cost: 0 } : p)
const hideSale = (s: Sale | undefined, u: User) => (s && u.role !== 'owner' ? { ...s, items: s.items.map((i) => ({ ...i, unitCost: 0 })) } : s)

export function createApi(sql: DatabaseSync, auth: ReturnType<typeof createAuth>) {
  const methods: Record<string, Method> = {
    'products.listProducts': { run: async (_a, u) => (await products.listProducts()).map((p) => hideProduct(p, u)) },
    'products.getProduct': { run: async ([id], u) => hideProduct(await products.getProduct(id), u) },
    'products.findByBarcode': {
      run: async ([code], u) => {
        const hit = await products.findByBarcode(String(code))
        return hit && { ...hit, product: hideProduct(hit.product, u) }
      },
    },
    'products.listCategories': { run: () => products.listCategories() },
    'products.saveProduct': { owner: true, write: true, run: ([p]) => products.saveProduct(p) },
    'products.deleteProduct': { owner: true, write: true, run: ([id]) => products.deleteProduct(id) },
    'products.newInternalCode': { owner: true, run: () => products.newInternalCode() },
    'products.saveCategory': { owner: true, write: true, run: ([c]) => products.saveCategory(c) },
    'products.deleteCategory': { owner: true, write: true, run: ([id]) => products.deleteCategory(id) },
    'products.categoryIdByName': { owner: true, write: true, run: ([n]) => products.categoryIdByName(String(n)) },

    'sales.createSale': {
      write: true,
      run: ([cart, payments, cashReceived, rid], u) =>
        db.transaction(async () => {
          if (typeof rid !== 'string' || !rid) throw new AppError('คำขอไม่ถูกต้อง')
          // คำขอเดิมส่งซ้ำ (เน็ตสะดุด) ต้องไม่เกิดบิลซ้อน
          const done = sql.prepare('SELECT saleId FROM requests WHERE rid = ? AND userId = ?').get(rid, u.id) as { saleId: number } | undefined
          if (done) return hideSale(await sales.getSale(done.saleId), u)
          if (!Array.isArray(payments) || payments.some((p: Payment) => !['cash', 'transfer'].includes(p.method) || !isInt(p.amount)) || !isInt(cashReceived)) {
            throw new AppError('ข้อมูลการชำระเงินไม่ถูกต้อง')
          }
          const sale = await sales.createSale(await checkCart(cart as Cart), payments, cashReceived)
          await db.sales.update(sale.id!, { cashier: u.name })
          sql.prepare('INSERT INTO requests (rid, saleId, userId) VALUES (?, ?, ?)').run(rid, sale.id!, u.id)
          return hideSale({ ...sale, cashier: u.name }, u)
        }),
    },
    'sales.voidSale': {
      owner: true, write: true,
      run: ([id, reason], u) => db.transaction(async () => {
        await sales.voidSale(id, String(reason))
        await db.sales.update(id, { voidedBy: u.name })
      }),
    },
    'sales.getSale': { run: async ([id], u) => hideSale(await sales.getSale(id), u) },
    'sales.searchSales': { run: async ([q, range], u) => (await sales.searchSales(String(q), range ?? undefined)).map((s) => hideSale(s, u)) },
    'sales.listHeld': { run: () => sales.listHeld() },
    'sales.holdBill': { write: true, run: ([b]) => sales.holdBill({ createdAt: Date.now(), label: String(b?.label ?? ''), cart: b.cart }) },
    'sales.removeHeld': { write: true, run: ([id]) => sales.removeHeld(id) },

    'stock.receiveStock': { owner: true, write: true, run: ([l, s, n]) => stock.receiveStock(l, s, n) },
    'stock.issueStock': { owner: true, write: true, run: ([l, r, n]) => stock.issueStock(l, r, n) },
    'stock.adjustStock': { owner: true, write: true, run: ([c, n]) => stock.adjustStock(c, n) },
    'stock.soldSince': { run: ([from, to]) => stock.soldSince(from, to ?? undefined) },
    'stock.listMovements': { owner: true, run: ([f]) => stock.listMovements(f) },
    'reports.salesReport': { owner: true, run: ([p, r]) => reports.salesReport(p, r) },

    'settings.getSettings': {
      run: async () => {
        const { pinHash: _unused, ...rest } = await settings.getSettings()
        return rest
      },
    },
    'settings.saveSettings': { owner: true, write: true, run: ([patch]) => settings.saveSettings(patch as Partial<Settings>) },

    'backup.exportData': { owner: true, write: true, run: () => backup.exportData() },
    'backup.importData': { owner: true, write: true, backupFirst: true, run: ([json]) => backup.importData(String(json)).then(() => sql.exec('DELETE FROM requests')) },
    'backup.clearAll': { owner: true, write: true, backupFirst: true, run: () => backup.clearAll().then(() => sql.exec('DELETE FROM requests')) },
    'backup.needsBackup': { run: async ([at], u) => u.role === 'owner' && backup.needsBackup(at ?? undefined) },
    'seed.loadSample': { owner: true, write: true, run: () => seed.loadSample() },
    'excel.importProducts': {
      owner: true, write: true,
      run: ([base64]) => {
        const buf = Buffer.from(String(base64), 'base64')
        return excel.importProducts({ arrayBuffer: async () => new Uint8Array(buf).buffer } as File)
      },
    },

    'users.list': { owner: true, run: () => auth.list() },
    'users.save': { owner: true, write: true, run: ([u]) => auth.save(u) },
  }
  return methods
}
