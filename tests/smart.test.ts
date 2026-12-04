import { describe, expect, it } from 'vitest'
import { bestSellers, cashOptions, initial, reorderList, searchKey } from '../src/lib/smart'
import type { Product } from '../src/types'

const DAY = 86_400_000
const product = (o: Partial<Product>): Product => ({ id: 1, name: 'x', baseUnit: 'ขวด', barcodes: [], allBarcodes: [], packUnits: [], cost: 0, price: 100, stock: 0, minStock: 0, allowDecimal: false, active: true, updatedAt: 0, ...o })

describe('ตัวช่วย', () => {
  it('ตัวอักษรบนการ์ดไม่ตัดสระหน้า/วรรณยุกต์', () => {
    expect(['ไข่ไก่', 'น้ำแข็ง', 'บะหมี่', 'Coke', 'เบียร์'].map(initial)).toEqual(['ไข่', 'น้ำ', 'บะ', 'C', 'เบี'])
  })
  it('ค้นหาทนวรรณยุกต์ตกและ เเ', () => {
    expect(searchKey('นำเเข็ง')).toBe(searchKey('น้ำแข็ง'))
  })
  it('ปุ่มเงินสดมีแต่ยอดที่พอจ่าย', () => {
    expect(cashOptions(13700)).toEqual([14000, 15000, 20000, 50000, 100000])
    expect(cashOptions(10000)).toEqual([50000, 100000])
  })
  it('แนะนำสั่งของตามความเร็วขาย ปัดเป็นแพ็ก', () => {
    const now = 100 * DAY
    const fast = product({ id: 1, stock: 10, packUnits: [{ name: 'แพ็ค', qty: 12 }] }) // ขายวันละ 5 → เหลือ 2 วัน
    const slow = product({ id: 2, stock: 100 })
    const low = product({ id: 3, stock: 2, minStock: 5 })
    const off = product({ id: 4, active: false, minStock: 5 })
    const r = reorderList([slow, low, fast, off], { 1: 150, 2: 3 }, now - 60 * DAY, now)
    expect(r.map((x) => [x.product.id, x.daysLeft, x.pack?.name, x.qty])).toEqual([[1, 2, 'แพ็ค', 5], [3, null, undefined, 8]])
  })
  it('ขายบ่อยเรียงตามจำนวน ไม่นับที่ถูกคืนหมด', () => {
    expect(bestSellers({ 1: 3, 2: 9, 3: 0 })).toEqual([2, 1])
  })
})
