import { db, AppError } from './db'
import type { Category, PackUnit, Product } from '../types'
import { randomInternalCode } from '../lib/barcode'
import { round3 } from '../lib/money'
import { searchKey } from '../lib/smart'

export const listProducts = () => db.products.orderBy('name').toArray()
export const getProduct = (id: number) => db.products.get(id)

export async function findByBarcode(code: string): Promise<{ product: Product; pack?: PackUnit } | undefined> {
  const product = await db.products.where('allBarcodes').equals(code.trim()).first()
  if (!product) return undefined
  return { product, pack: product.packUnits.find((u) => u.barcode === code.trim()) }
}

export function matches(p: Product, q: string) {
  const s = q.trim().toLowerCase()
  const name = searchKey(p.name)
  return !s || s.split(/\s+/).every((w) => name.includes(searchKey(w))) || p.allBarcodes.some((b) => b.toLowerCase().includes(s))
}

export type ProductInput = Omit<Product, 'allBarcodes' | 'updatedAt'>

/** บันทึกสินค้า: สินค้าใหม่ใช้ stock เป็นยอดเริ่มต้น / สินค้าเดิมจะไม่แก้สต็อก */
export function saveProduct(input: ProductInput): Promise<number> {
  const name = input.name.trim()
  if (!name) throw new AppError('กรุณาใส่ชื่อสินค้า')
  if (!input.baseUnit.trim()) throw new AppError('กรุณาใส่หน่วยย่อย')
  const barcodes = input.barcodes.map((b) => b.trim()).filter(Boolean)
  const packUnits = input.packUnits.map((u) => ({ ...u, name: u.name.trim(), barcode: u.barcode?.trim() || undefined }))
  if (packUnits.some((u) => !u.name || !(u.qty > 0))) throw new AppError('หน่วยบรรจุต้องมีชื่อและจำนวนมากกว่า 0')
  if (new Set(packUnits.map((u) => u.name)).size !== packUnits.length) throw new AppError('ชื่อหน่วยบรรจุซ้ำกัน')
  const all = [...barcodes, ...packUnits.flatMap((u) => (u.barcode ? [u.barcode] : []))]
  if (new Set(all).size !== all.length) throw new AppError('มีบาร์โค้ดซ้ำกันภายในสินค้านี้')

  return db.transaction('rw', db.products, db.stockMovements, async () => {
    for (const code of all) {
      const other = await db.products.where('allBarcodes').equals(code).filter((p) => p.id !== input.id).first()
      if (other) throw new AppError(`บาร์โค้ด ${code} ซ้ำกับสินค้า "${other.name}"`)
    }
    const data: Product = { ...input, name, barcodes, packUnits, allBarcodes: all, updatedAt: Date.now() }
    if (input.id) {
      const old = await db.products.get(input.id)
      if (!old) throw new AppError('ไม่พบสินค้า')
      await db.products.put({ ...data, stock: old.stock })
      return input.id
    }
    delete data.id
    data.stock = round3(data.stock || 0)
    const id = await db.products.add(data)
    if (data.stock) {
      await db.stockMovements.add({ productId: id, type: 'ADJUST', createdAt: Date.now(), qty: data.stock, unitCost: data.cost, balanceAfter: data.stock, reason: 'ยอดเริ่มต้น' })
    }
    return id
  })
}

export function deleteProduct(id: number) {
  return db.transaction('rw', db.products, db.stockMovements, async () => {
    if (await db.stockMovements.where('productId').equals(id).count()) {
      throw new AppError('สินค้านี้มีประวัติแล้ว ลบไม่ได้ ให้ใช้ "ปิดขาย" แทน')
    }
    await db.products.delete(id)
  })
}

export async function newInternalCode(): Promise<string> {
  for (;;) {
    const c = randomInternalCode()
    if (!(await db.products.where('allBarcodes').equals(c).count())) return c
  }
}

export const listCategories = () => db.categories.orderBy('sortOrder').toArray()
export async function saveCategory(c: Category) {
  const name = c.name.trim()
  if (!name) throw new AppError('กรุณาใส่ชื่อหมวดหมู่')
  if (await db.categories.where('name').equals(name).filter((x) => x.id !== c.id).count()) throw new AppError('มีหมวดหมู่นี้แล้ว')
  return db.categories.put({ ...c, name })
}
export function deleteCategory(id: number) {
  return db.transaction('rw', db.categories, db.products, async () => {
    await db.products.where('categoryId').equals(id).modify((p) => { delete p.categoryId })
    await db.categories.delete(id)
  })
}
export async function categoryIdByName(name: string): Promise<number | undefined> {
  const n = name.trim()
  if (!n) return undefined
  return db.transaction('rw', db.categories, async () => {
    const found = await db.categories.where('name').equals(n).first()
    return found?.id ?? (await db.categories.add({ name: n, sortOrder: await db.categories.count() }))
  })
}
