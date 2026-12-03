// ตะกร้าปัจจุบัน (คงอยู่เมื่อเปลี่ยนหน้าหรือรีเฟรช)
import { useSyncExternalStore } from 'react'
import type { Cart, CartLine, PackUnit, Product } from '../types'
import { packPrice } from './units'
import { round3 } from './money'

const KEY = 'pos-cart'
const empty: Cart = { lines: [], discountType: 'baht', discountValue: 0 }
function load(): Cart {
  try { return { ...empty, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return empty }
}
let cart = load()
const subs = new Set<() => void>()
export const getCart = () => cart
export function setCart(next: Cart) {
  cart = next
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* ไม่มีพื้นที่เก็บ */ }
  subs.forEach((f) => f())
}
export const clearCart = () => setCart(empty)
export const useCart = () => useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f) }, getCart)

export function addLine(line: CartLine) {
  const old = cart.lines.find((l) => l.key === line.key)
  setCart({
    ...cart,
    lines: old ? cart.lines.map((l) => (l === old ? { ...l, qty: round3(l.qty + line.qty) } : l)) : [...cart.lines, line],
  })
  return line.key
}
export const addProduct = (p: Product, pack?: PackUnit, qty = 1) =>
  addLine({
    key: `${p.id}:${pack?.name ?? ''}`,
    productId: p.id!,
    name: p.name,
    unitLabel: pack?.name ?? p.baseUnit,
    unitQty: pack?.qty ?? 1,
    qty,
    unitPrice: pack ? packPrice(p, pack) : p.price,
    discount: 0,
    allowDecimal: !pack && p.allowDecimal,
  })
export const updateLine = (key: string, patch: Partial<CartLine>) =>
  setCart({ ...cart, lines: cart.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) })
export const removeLine = (key: string) => setCart({ ...cart, lines: cart.lines.filter((l) => l.key !== key) })
