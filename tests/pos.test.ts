import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/services/db'
import { findByBarcode, saveProduct } from '../src/services/products'
import { createSale, voidSale } from '../src/services/sales'
import { adjustStock, issueStock, receiveStock, soldSince } from '../src/services/stock'
import { salesReport, summarize } from '../src/services/reports'
import { clearAll, exportData, importData } from '../src/services/backup'
import { loadSample } from '../src/services/seed'
import { ean13 } from '../src/lib/barcode'
import { rangeOf, fromDayKey, DAY } from '../src/lib/date'
import { stockText } from '../src/lib/units'
import type { Cart } from '../src/types'

const make = (patch = {}) => saveProduct({
  name: 'น้ำอัดลม', baseUnit: 'ขวด', barcodes: ['111'], packUnits: [{ name: 'ลัง', qty: 24, barcode: '222' }],
  cost: 1000, price: 1500, stock: 5, minStock: 0, allowDecimal: false, active: true, ...patch,
})
const cart = (productId: number, qty: number): Cart => ({
  discountType: 'baht', discountValue: 0,
  lines: [{ key: 'a', productId, name: 'น้ำอัดลม', unitLabel: 'ขวด', unitQty: 1, qty, unitPrice: 1500, discount: 0, allowDecimal: false }],
})
const sell = (id: number, qty: number, at?: number) => createSale(cart(id, qty), [{ method: 'cash', amount: 1500 * qty }], 1500 * qty, at)
const stock = async (id: number) => (await db.products.get(id))!.stock

beforeEach(() => clearAll())

describe('สต็อกและบาร์โค้ด', () => {
  it('รับ 3 ลัง × 24 = +72 และต้นทุนเฉลี่ยถูกต้อง', async () => {
    const id = await make({ stock: 28 })
    await receiveStock([{ productId: id, unitName: 'ลัง', unitQty: 24, qty: 3, unitCost: 28800 }])
    const p = (await db.products.get(id))!
    expect(p.stock).toBe(100)
    expect(p.cost).toBe(Math.round((28 * 1000 + 72 * 1200) / 100))
    expect(stockText(p)).toBe('4 ลัง 4 ขวด (100 ขวด)')
  })
  it('บาร์โค้ดลังรู้หน่วย และห้ามซ้ำ', async () => {
    await make()
    expect((await findByBarcode('222'))?.pack?.name).toBe('ลัง')
    await expect(make({ name: 'อื่น', barcodes: ['222'], packUnits: [] })).rejects.toThrow('ซ้ำ')
  })
  it('เบิกเกินไม่ได้และ rollback ทั้งชุด / ตรวจนับปรับยอด', async () => {
    const id = await make()
    const line = { productId: id, unitName: 'ขวด', unitQty: 1, qty: 3 }
    await expect(issueStock([line, line], 'ชำรุด')).rejects.toThrow('ไม่พอ')
    expect(await stock(id)).toBe(5)
    await adjustStock([{ productId: id, qty: 9 }])
    expect(await stock(id)).toBe(9)
  })
  it('EAN-13 check digit', () => expect(ean13('400638133393')).toBe('4006381333931'))
})

describe('ขาย ยกเลิก รายงาน', () => {
  it('ขายตัดสต็อก เลขบิลรันรายวัน ยกเลิกคืนสต็อก', async () => {
    const id = await make()
    const at = fromDayKey('2025-01-15') + 3600_000
    const a = await sell(id, 2, at)
    const b = await sell(id, 1, at)
    expect([a.receiptNo, b.receiptNo]).toEqual(['R-250115-0001', 'R-250115-0002'])
    expect((await sell(id, 1, at + DAY)).receiptNo).toBe('R-250116-0001')
    expect(await stock(id)).toBe(1)
    await voidSale(a.id!, 'ลูกค้าคืน')
    expect(await stock(id)).toBe(3)
    const s = summarize(await db.sales.toArray())
    expect([s.net, s.profit, s.voided]).toEqual([3000, 1000, 1])
    await expect(voidSale(a.id!, 'ซ้ำ')).rejects.toThrow()
  })
  it('สต็อกไม่พอ = ไม่บันทึกอะไรเลย', async () => {
    const id = await make()
    await expect(sell(id, 6)).rejects.toThrow('ไม่พอ')
    expect([await db.sales.count(), await db.counters.count(), await stock(id)]).toEqual([0, 0, 5])
  })
  it('ผลรวมรายวัน = รายเดือน และกำไรใช้ทุน ณ เวลาขาย', async () => {
    await loadSample()
    const month = rangeOf('month', Date.now() - 31 * DAY)
    const m = await salesReport('month', month)
    expect(m.summary.net).toBeGreaterThan(0)
    expect(m.series.reduce((a, x) => a + x.net, 0)).toBe(m.summary.net)
    await db.products.toCollection().modify((p) => { p.cost = 1 })
    expect((await salesReport('month', month)).summary.profit).toBe(m.summary.profit)
  })
})

describe('ตัวช่วยจากยอดขาย', () => {
  it('ยอดขายสุทธิไม่นับบิลที่ยกเลิก', async () => {
    const id = await make({ stock: 20 })
    await sell(id, 3)
    await voidSale((await sell(id, 2)).id!, 'ผิด')
    expect((await soldSince(0)).sold[id]).toBe(3)
  })
  it('วันที่ยังไม่จบ เทียบเมื่อวานถึงเวลาเดียวกัน', async () => {
    const id = await make({ stock: 20 })
    const today = fromDayKey('2026-12-04'), now = today + 10 * 3600_000
    await sell(id, 1, today - DAY + 9 * 3600_000)
    await sell(id, 5, today - DAY + 15 * 3600_000)
    const r = await salesReport('day', rangeOf('day', now), now)
    expect([r.partial, r.previous.net]).toEqual([true, 1500])
    expect((await salesReport('day', rangeOf('day', now), now + 2 * DAY)).previous.net).toBe(9000)
  })
})

describe('สำรองข้อมูล', () => {
  it('Backup → ล้าง → Restore ครบทุกตาราง', async () => {
    await loadSample()
    const count = () => Promise.all(db.tables.map((t) => t.count()))
    const json = await exportData()
    const before = await count()
    await clearAll()
    await importData(json)
    expect(await count()).toEqual(before)
    await expect(importData('{"x":1}')).rejects.toThrow()
  })
})
