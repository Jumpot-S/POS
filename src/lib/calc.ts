import type { Cart, CartLine, Settings } from '../types'

export const lineTotal = (l: CartLine) => Math.max(0, Math.round(l.unitPrice * l.qty) - l.discount)

export function totals(cart: Cart, vatMode: Settings['vatMode']) {
  const subtotal = cart.lines.reduce((s, l) => s + lineTotal(l), 0)
  const rawDiscount = cart.discountType === 'percent'
    ? Math.round((subtotal * Math.min(100, cart.discountValue)) / 100)
    : Math.round(cart.discountValue * 100)
  const discount = Math.min(subtotal, Math.max(0, rawDiscount))
  const total = subtotal - discount
  const vat = vatMode === 'included' ? Math.round((total * 7) / 107) : 0
  return { subtotal, discount, total, vat }
}
