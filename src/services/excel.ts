import { AppError, db } from './db'
import { categoryIdByName, saveProduct } from './products'
import { downloadProducts, downloadTemplate, header } from '../lib/excelRows'
import { toSatang } from '../lib/money'
import type { PackUnit } from '../types'

export { downloadTemplate }

export async function exportProducts() {
  await downloadProducts(await db.products.toArray(), await db.categories.toArray())
}

export async function importProducts(file: File) {
  const XLSX = await import('xlsx')
  let rows: Record<string, unknown>[]
  try {
    const wb = XLSX.read(await file.arrayBuffer())
    rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' })
  } catch { throw new AppError('อ่านไฟล์ Excel ไม่ได้') }
  if (!rows.length || !(header[0] in rows[0])) throw new AppError('รูปแบบไฟล์ไม่ตรงกับ Template')

  let added = 0, updated = 0
  const errors: string[] = []
  for (const [i, r] of rows.entries()) {
    const s = (k: number) => String(r[header[k]] ?? '').trim()
    const num = (k: number) => Number(s(k).replace(/,/g, '')) || 0
    try {
      const barcodes = s(3).split(',').map((x) => x.trim()).filter(Boolean)
      const packUnits: PackUnit[] = [10, 14, 18].filter((k) => s(k)).map((k) => ({ name: s(k), qty: num(k + 1), barcode: s(k + 2) || undefined, price: s(k + 3) ? toSatang(s(k + 3)) : undefined }))
      let old = barcodes.length ? await db.products.where('allBarcodes').anyOf(barcodes).first() : undefined
      old ??= await db.products.filter((p) => p.name === s(0)).first()
      await saveProduct({
        id: old?.id, image: old?.image, name: s(0), categoryId: await categoryIdByName(s(1)), baseUnit: s(2) || 'ชิ้น', barcodes, packUnits,
        cost: toSatang(s(4)), price: toSatang(s(5)), stock: num(6), minStock: num(7), allowDecimal: s(8) === 'ใช่', active: s(9) !== 'ไม่',
      })
      if (old) updated++; else added++
    } catch (e) {
      errors.push(`แถว ${i + 2}: ${e instanceof AppError ? e.message : 'ข้อมูลไม่ถูกต้อง'}`)
    }
  }
  return { added, updated, errors }
}
