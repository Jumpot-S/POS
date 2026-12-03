import { describe, expect, it } from 'vitest'
import { maxQty, remaining } from '../src/lib/limit'
import type { CartLine } from '../src/types'

const line = (key: string, unitQty: number, qty: number, allowDecimal = false): CartLine =>
  ({ key, productId: 1, name: 'x', unitLabel: 'u', unitQty, qty, unitPrice: 100, discount: 0, allowDecimal })

describe('ล็อกสต็อก', () => {
  it('ขวดและลังของสินค้าเดียวกันใช้สต็อกร่วมกัน', () => {
    const p = { id: 1, stock: 30 }
    const lines = [line('a', 1, 4), line('b', 24, 1)]
    expect(remaining(p, lines)).toBe(2)
    expect(maxQty(p, lines, lines[0])).toBe(6)
    expect(maxQty(p, lines, lines[1])).toBe(1)
  })
  it('สต็อกหมด/ติดลบ = 0 และทศนิยมไม่ปัดขึ้น', () => {
    expect(remaining({ id: 1, stock: -3 }, [])).toBe(0)
    expect(maxQty({ id: 1, stock: 0.75 }, [], line('a', 1, 1, true))).toBe(0.75)
  })
})
