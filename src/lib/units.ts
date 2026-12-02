import type { PackUnit, Product } from '../types'
import { qtyText, round3 } from './money'

export const packPrice = (p: Product, u: PackUnit) => u.price ?? Math.round(p.price * u.qty)

/** เช่น "3 ลัง 5 ขวด (77 ขวด)" */
export function stockText(p: Pick<Product, 'stock' | 'baseUnit' | 'packUnits'>): string {
  const total = `${qtyText(p.stock)} ${p.baseUnit}`
  let rest = Math.abs(p.stock)
  const parts: string[] = []
  for (const u of [...p.packUnits].sort((a, b) => b.qty - a.qty)) {
    if (u.qty <= 1) continue
    const n = Math.floor(round3(rest / u.qty))
    if (n > 0) { parts.push(`${n} ${u.name}`); rest = round3(rest - n * u.qty) }
  }
  if (!parts.length) return total
  if (rest > 0) parts.push(`${qtyText(rest)} ${p.baseUnit}`)
  return `${p.stock < 0 ? '-' : ''}${parts.join(' ')} (${total})`
}
