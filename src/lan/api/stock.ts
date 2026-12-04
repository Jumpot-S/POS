import { read, write } from '../client'
import type { MovementType, ReceiptLine, StockMovement } from '../../types'
import type { Range } from '../../lib/date'

export const receiveStock = (lines: ReceiptLine[], supplier = '', note = '') => write<number>('stock.receiveStock', lines, supplier, note)
export const issueStock = (lines: ReceiptLine[], reason: string, note = '') => write<void>('stock.issueStock', lines, reason, note)
export const adjustStock = (counts: { productId: number; qty: number }[], note = '') => write<void>('stock.adjustStock', counts, note)
export const listMovements = (f: { productId?: number; type?: MovementType; range?: Range; limit?: number }) => read<StockMovement[]>('stock.listMovements', f)
export const soldSince = (from: number, to?: number) => read<{ sold: Record<number, number>; firstSaleAt?: number }>('stock.soldSince', from, to ?? null)
