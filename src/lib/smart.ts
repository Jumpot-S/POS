// ตัวช่วยคิดแบบกฎคำนวณ ทำงานในเครื่อง ไม่ใช้เน็ต
import { round3 } from './money'
import type { PackUnit, Product } from '../types'

const DAY = 86_400_000

/** ตัวอักษรบนการ์ดที่ไม่มีรูป: รวมสระหน้า สระบน/ล่าง และวรรณยุกต์ ("ไข่ไก่" → "ไข่") */
export function initial(name: string) {
  const s = name.trim()
  return /^[เ-ไ]?[ก-ฮ][ะ-ฺ็-๎]*/.exec(s)?.[0] ?? [...s][0] ?? '?'
}

/** ทำข้อความให้เทียบกันได้แม้พิมพ์วรรณยุกต์ผิด/ตก หรือพิมพ์ เเ แทน แ */
export const searchKey = (s: string) => s.toLowerCase().replace(/เเ/g, 'แ').replace(/[็-๎\s]/g, '')

/** ยอดเงินที่ลูกค้าน่าจะยื่นให้ (สตางค์) เฉพาะที่มากกว่ายอดบิล */
export function cashOptions(total: number) {
  const up = [20, 50, 100, 500, 1000].map((b) => Math.ceil(total / (b * 100)) * b * 100)
  return [...new Set(up)].filter((v) => v > total).sort((a, b) => a - b)
}

export interface Reorder {
  product: Product
  daysLeft: number | null // null = ช่วงนี้ไม่มีการขาย
  pack?: PackUnit
  qty: number // จำนวนตามหน่วย pack (หรือหน่วยย่อย)
}

/** สินค้าที่ควรสั่ง: จะหมดใน 7 วันตามความเร็วขาย หรือถึงจุดขั้นต่ำ — สั่งให้พอขาย 14 วัน */
export function reorderList(products: Product[], sold: Record<number, number>, firstSaleAt: number | undefined, now: number): Reorder[] {
  const days = Math.min(30, Math.max(7, Math.ceil((now - (firstSaleAt ?? now)) / DAY)))
  return products.flatMap((p) => {
    if (!p.active) return []
    const perDay = Math.max(0, sold[p.id!] ?? 0) / days
    const stock = Math.max(0, p.stock)
    const daysLeft = perDay > 0 ? Math.floor(stock / perDay) : null
    const low = p.minStock > 0 && p.stock <= p.minStock
    if (!low && !(daysLeft !== null && daysLeft <= 7)) return []
    const need = round3(Math.max(perDay * 14, p.minStock * 2, 1) - stock)
    if (need <= 0) return []
    const packs = p.packUnits.filter((u) => u.qty > 1).sort((a, b) => a.qty - b.qty)
    const pack = packs.filter((u) => u.qty <= need).at(-1) ?? packs[0]
    return [{ product: p, daysLeft, pack, qty: Math.ceil(round3(need / (pack?.qty ?? 1))) }]
  }).sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999))
}

/** รหัสสินค้าที่ขายได้จำนวนมากที่สุด */
export const bestSellers = (sold: Record<number, number>, n = 8) =>
  Object.entries(sold).filter(([, q]) => q > 0).sort((a, b) => b[1] - a[1]).slice(0, n).map(([id]) => Number(id))
