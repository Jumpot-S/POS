import { AppError, db } from './db'
import { categoryIdByName, saveProduct } from './products'
import { downloadXlsx } from '../lib/files'
import { toSatang } from '../lib/money'
import type { PackUnit } from '../types'

const header = ['ชื่อสินค้า', 'หมวดหมู่', 'หน่วยย่อย', 'บาร์โค้ด (คั่นด้วย ,)', 'ทุนต่อหน่วย', 'ราคาขาย', 'สต็อกเริ่มต้น', 'จุดแจ้งเตือน', 'ขายทศนิยม (ใช่/ไม่)', 'เปิดขาย (ใช่/ไม่)',
  ...[1, 2, 3].flatMap((n) => [`บรรจุ${n} ชื่อ`, `บรรจุ${n} จำนวน`, `บรรจุ${n} บาร์โค้ด`, `บรรจุ${n} ราคา`])]

export const downloadTemplate = () => downloadXlsx([{ name: 'สินค้า', rows: [header,
  ['น้ำดื่ม 600 มล. (ตัวอย่าง)', 'เครื่องดื่ม', 'ขวด', '8850000000017', 4.5, 7, 48, 12, 'ไม่', 'ใช่', 'แพ็ค', 12, '', 75]] }], 'product-template.xlsx')

export async function exportProducts() {
  const [products, cats] = await Promise.all([db.products.toArray(), db.categories.toArray()])
  const rows = products.map((p) => [p.name, cats.find((c) => c.id === p.categoryId)?.name ?? '', p.baseUnit, p.barcodes.join(','),
    p.cost / 100, p.price / 100, p.stock, p.minStock, p.allowDecimal ? 'ใช่' : 'ไม่', p.active ? 'ใช่' : 'ไม่',
    ...p.packUnits.flatMap((u) => [u.name, u.qty, u.barcode ?? '', u.price === undefined ? '' : u.price / 100])])
  await downloadXlsx([{ name: 'สินค้า', rows: [header, ...rows] }], 'products.xlsx')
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
