import type { Product } from '../types'

export function matches(p: Product, q: string) {
  const s = q.trim().toLowerCase()
  return !s || s.split(/\s+/).every((w) => p.name.toLowerCase().includes(w)) || p.allBarcodes.some((b) => b.toLowerCase().includes(s))
}
