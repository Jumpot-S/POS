import { downloadXlsx } from './files'
import type { Category, Product } from '../types'

export const header = ['ชื่อสินค้า', 'หมวดหมู่', 'หน่วยย่อย', 'บาร์โค้ด (คั่นด้วย ,)', 'ทุนต่อหน่วย', 'ราคาขาย', 'สต็อกเริ่มต้น', 'จุดแจ้งเตือน', 'ขายทศนิยม (ใช่/ไม่)', 'เปิดขาย (ใช่/ไม่)',
  ...[1, 2, 3].flatMap((n) => [`บรรจุ${n} ชื่อ`, `บรรจุ${n} จำนวน`, `บรรจุ${n} บาร์โค้ด`, `บรรจุ${n} ราคา`])]

export const downloadTemplate = () => downloadXlsx([{ name: 'สินค้า', rows: [header,
  ['น้ำดื่ม 600 มล. (ตัวอย่าง)', 'เครื่องดื่ม', 'ขวด', '8850000000017', 4.5, 7, 48, 12, 'ไม่', 'ใช่', 'แพ็ค', 12, '', 75]] }], 'product-template.xlsx')

export async function downloadProducts(products: Product[], cats: Category[]) {
  const rows = products.map((p) => [p.name, cats.find((c) => c.id === p.categoryId)?.name ?? '', p.baseUnit, p.barcodes.join(','),
    p.cost / 100, p.price / 100, p.stock, p.minStock, p.allowDecimal ? 'ใช่' : 'ไม่', p.active ? 'ใช่' : 'ไม่',
    ...p.packUnits.flatMap((u) => [u.name, u.qty, u.barcode ?? '', u.price === undefined ? '' : u.price / 100])])
  await downloadXlsx([{ name: 'สินค้า', rows: [header, ...rows] }], 'products.xlsx')
}
