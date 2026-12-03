import { write } from '../client'
import { listCategories, listProducts } from './products'
import { downloadProducts } from '../../lib/excelRows'

export { downloadTemplate } from '../../lib/excelRows'
export const exportProducts = async () => downloadProducts(await listProducts(), await listCategories())
export async function importProducts(file: File) {
  const base64 = await new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
  return write<{ added: number; updated: number; errors: string[] }>('excel.importProducts', base64)
}
