// ล็อกไม่ให้ใส่ตะกร้าเกินสต็อก (ใช้เมื่อไม่ได้เปิด "อนุญาตขายสต็อกติดลบ")
import type { CartLine, Product } from '../types'
import { round3 } from './money'

/** สต็อก (หน่วยย่อย) ที่ยังใส่ตะกร้าได้ ไม่นับรายการ exceptKey */
export function remaining(p: Pick<Product, 'id' | 'stock'>, lines: CartLine[], exceptKey?: string) {
  const used = lines.reduce((a, l) => (l.productId === p.id && l.key !== exceptKey ? a + l.qty * l.unitQty : a), 0)
  return Math.max(0, round3(p.stock - used))
}

/** จำนวนสูงสุดของรายการนี้ (หน่วยขาย) */
export function maxQty(p: Pick<Product, 'id' | 'stock'>, lines: CartLine[], line: CartLine) {
  const n = remaining(p, lines, line.key) / line.unitQty
  return line.allowDecimal ? Math.floor(n * 1000 + 1e-6) / 1000 : Math.floor(n + 1e-9)
}
