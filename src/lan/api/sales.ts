import { read, write } from '../client'
import { AppError } from './db'
import type { Cart, HeldBill, Payment, Sale } from '../../types'
import type { Range } from '../../lib/date'

const PENDING = 'pos-lan-pending'
/** บิลเดิมที่กดซ้ำหลังเน็ตสะดุด ใช้รหัสคำขอเดิม เครื่องกลางจึงไม่บันทึกซ้อน */
export async function createSale(cart: Cart, payments: Payment[], cashReceived: number): Promise<Sale> {
  const signature = JSON.stringify([cart, payments, cashReceived])
  let pending: { signature: string; rid: string; at: number } | null = null
  try { pending = JSON.parse(localStorage.getItem(PENDING) ?? 'null') } catch { /* ใช้รหัสใหม่ */ }
  // เก็บไว้ 10 นาที กันบิลของลูกค้าคนถัดไปที่ซื้อเหมือนกันถูกมองว่าเป็นบิลเดิม
  if (pending?.signature !== signature || Date.now() - pending.at > 600_000) pending = { signature, rid: crypto.randomUUID(), at: Date.now() }
  localStorage.setItem(PENDING, JSON.stringify(pending))
  try {
    const sale = await write<Sale>('sales.createSale', cart, payments, cashReceived, pending.rid)
    localStorage.removeItem(PENDING)
    return sale
  } catch (e) {
    if (e instanceof AppError && !e.message.startsWith('ติดต่อเครื่องกลางไม่ได้')) localStorage.removeItem(PENDING)
    throw e
  }
}
export const voidSale = (id: number, reason: string) => write<void>('sales.voidSale', id, reason)
export const getSale = (id: number) => read<Sale | undefined>('sales.getSale', id)
export const searchSales = (q: string, range?: Range) => read<Sale[]>('sales.searchSales', q, range ?? null)
export const listHeld = () => read<HeldBill[]>('sales.listHeld')
export const holdBill = (b: HeldBill) => write<number>('sales.holdBill', b)
export const removeHeld = (id: number) => write<void>('sales.removeHeld', id)
