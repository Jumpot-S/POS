// ชั้นข้อมูล: มีเฉพาะโฟลเดอร์ services ที่เรียก Dexie ได้
import Dexie, { type Table } from 'dexie'
import type { Category, HeldBill, Product, Sale, StockMovement, StockReceipt } from '../types'

export class PosDB extends Dexie {
  products!: Table<Product, number>
  categories!: Table<Category, number>
  sales!: Table<Sale, number>
  stockMovements!: Table<StockMovement, number>
  stockReceipts!: Table<StockReceipt, number>
  heldBills!: Table<HeldBill, number>
  settings!: Table<{ key: string; value: unknown }, string>
  counters!: Table<{ key: string; value: number }, string>

  constructor() {
    super('grocery-pos-db')
    this.version(1).stores({
      products: '++id, name, categoryId, *allBarcodes, updatedAt',
      categories: '++id, name, sortOrder',
      sales: '++id, &receiptNo, createdAt, status, [status+createdAt]',
      stockMovements: '++id, productId, type, createdAt, refId, [productId+createdAt]',
      stockReceipts: '++id, createdAt, supplier',
      heldBills: '++id, createdAt',
      settings: 'key',
      counters: 'key',
    })
  }
}
export const db = new PosDB()

/** ข้อความที่แสดงให้ผู้ใช้เห็นได้ (ภาษาไทย) */
export class AppError extends Error {}
