import type { Product } from '../types'
import { searchKey } from './smart'

export function matches(p: Product, q: string) {
  const s = q.trim().toLowerCase()
  const name = searchKey(p.name)
  return !s || s.split(/\s+/).every((w) => name.includes(searchKey(w))) || p.allBarcodes.some((b) => b.toLowerCase().includes(s))
}
