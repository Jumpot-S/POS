// ข้อมูลตัวอย่างสำหรับทดลองใช้
import { db, AppError } from './db'
import { receiptNumber } from './sales'
import { saveSettings } from './settings'
import { ean13 } from '../lib/barcode'
import { DAY, startOfDay } from '../lib/date'
import type { Product, Sale, StockMovement } from '../types'

type Row = [name: string, cat: string, unit: string, cost: number, price: number, packs?: [string, number, number?][]]
const rows: Row[] = [
  ['น้ำดื่ม 600 มล.', 'เครื่องดื่ม', 'ขวด', 4.5, 7, [['แพ็ค', 12, 75]]],
  ['น้ำอัดลมโคล่า กระป๋อง', 'เครื่องดื่ม', 'กระป๋อง', 11, 15, [['แพ็ค', 6, 85], ['ลัง', 24, 320]]],
  ['ชาเขียว 500 มล.', 'เครื่องดื่ม', 'ขวด', 15, 20, [['ลัง', 24, 450]]],
  ['เครื่องดื่มชูกำลัง', 'เครื่องดื่ม', 'ขวด', 8.5, 12, [['แพ็ค', 10, 105]]],
  ['นมกล่อง UHT 200 มล.', 'เครื่องดื่ม', 'กล่อง', 9.5, 13, [['แพ็ค', 4, 49], ['ลัง', 36]]],
  ['กาแฟ 3 อิน 1', 'เครื่องดื่ม', 'ซอง', 3.5, 5, [['แพ็ค', 27, 120]]],
  ['บะหมี่กึ่งสำเร็จรูป ต้มยำ', 'อาหารแห้ง', 'ซอง', 5.5, 7, [['ลัง', 30, 190]]],
  ['ปลากระป๋องซอสมะเขือเทศ', 'อาหารแห้ง', 'กระป๋อง', 16, 20, [['แพ็ค', 10, 190]]],
  ['ข้าวสาร 5 กก.', 'อาหารแห้ง', 'ถุง', 150, 185],
  ['ไข่ไก่ เบอร์ 2', 'ของสด', 'ฟอง', 3.5, 4.5, [['แผง', 30, 125]]],
  ['น้ำแข็ง', 'ของสด', 'ถุง', 6, 10],
  ['น้ำมันพืช 1 ลิตร', 'เครื่องปรุง', 'ขวด', 48, 55, [['ลัง', 12]]],
  ['น้ำปลา 700 มล.', 'เครื่องปรุง', 'ขวด', 24, 32, [['ลัง', 12]]],
  ['ซีอิ๊วขาว 300 มล.', 'เครื่องปรุง', 'ขวด', 19, 25],
  ['น้ำตาลทราย 1 กก.', 'เครื่องปรุง', 'ถุง', 23, 28],
  ['ขนมมันฝรั่งทอด', 'ขนม', 'ซอง', 15, 20, [['แพ็ค', 12]]],
  ['เวเฟอร์ช็อกโกแลต', 'ขนม', 'ชิ้น', 3.5, 5, [['กล่อง', 24, 110]]],
  ['ผงซักฟอก 400 ก.', 'ของใช้', 'ถุง', 28, 35],
  ['สบู่ก้อน', 'ของใช้', 'ก้อน', 11, 15, [['แพ็ค', 4, 55]]],
  ['ยาสีฟัน 90 ก.', 'ของใช้', 'หลอด', 32, 42],
]

export async function loadSample() {
  if (await db.products.count()) throw new AppError('มีสินค้าอยู่แล้ว กรุณา "ล้างข้อมูลทั้งหมด" ก่อนโหลดข้อมูลตัวอย่าง')
  let seed = 42
  const rnd = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n }
  const now = Date.now()
  await db.transaction('rw', [db.products, db.categories, db.sales, db.stockMovements, db.settings], async () => {
    const cats = [...new Set(rows.map((r) => r[1]))]
    const catIds = new Map<string, number>()
    for (const [i, name] of cats.entries()) {
      const found = await db.categories.where('name').equals(name).first()
      catIds.set(name, found?.id ?? (await db.categories.add({ name, sortOrder: i })))
    }
    const products: Product[] = []
    const start = startOfDay(now) - 59 * DAY
    for (const [i, [name, cat, unit, cost, price, packs]] of rows.entries()) {
      const code = ean13(`88599${String(i).padStart(5, '0')}00`)
      const packUnits = (packs ?? []).map(([n, qty, pr], j) => ({ name: n, qty, barcode: ean13(`88599${String(i).padStart(5, '0')}1${j}`), price: pr ? pr * 100 : undefined }))
      const p: Product = {
        name, categoryId: catIds.get(cat), baseUnit: unit, barcodes: [code], packUnits,
        allBarcodes: [code, ...packUnits.map((u) => u.barcode)], cost: cost * 100, price: price * 100,
        stock: 600, minStock: 12, allowDecimal: false, active: true, updatedAt: now,
      }
      p.id = await db.products.add(p)
      await db.stockMovements.add({ productId: p.id, type: 'ADJUST', createdAt: start, qty: 600, unitCost: p.cost, balanceAfter: 600, reason: 'ยอดเริ่มต้น' })
      products.push(p)
    }
    const moves: StockMovement[] = []
    for (let d = 0; d < 60; d++) {
      const day = start + d * DAY
      const times = Array.from({ length: 4 + rnd(6) }, () => day + (7 * 3600 + rnd(13 * 3600)) * 1000).filter((t) => t <= now).sort((a, b) => a - b)
      let n = 0
      for (const t of times) {
        const picked = new Set<Product>()
        for (let k = 1 + rnd(3); k > 0; k--) picked.add(products[rnd(products.length)])
        const items = [...picked].map((p) => {
          const qty = Math.min(1 + rnd(3), p.stock)
          p.stock -= qty
          return { productId: p.id!, name: p.name, unitLabel: p.baseUnit, qty, baseQty: qty, unitPrice: p.price, unitCost: p.cost, discount: 0, lineTotal: p.price * qty }
        }).filter((x) => x.qty > 0)
        if (!items.length) continue
        const total = items.reduce((a, x) => a + x.lineTotal, 0)
        const method = rnd(4) === 0 ? ('transfer' as const) : ('cash' as const)
        const sale: Sale = { receiptNo: receiptNumber('S', t, ++n), createdAt: t, status: 'paid', items, subtotal: total, discount: 0, vat: 0, total, payments: [{ method, amount: total }], cashReceived: method === 'cash' ? total : 0, change: 0 }
        const id = await db.sales.add(sale)
        for (const x of items) {
          const p = products.find((q) => q.id === x.productId)!
          moves.push({ productId: p.id!, type: 'SALE', createdAt: t, refId: id, qty: -x.qty, unitCost: x.unitCost, balanceAfter: p.stock, reason: sale.receiptNo })
        }
      }
    }
    await db.stockMovements.bulkAdd(moves)
    for (const p of products) await db.products.update(p.id!, { stock: p.stock })
    await saveSettings({ quickKeys: [products[10].id!, products[9].id!, products[0].id!, products[6].id!] })
  })
}
