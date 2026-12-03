import { read, write } from '../client'
import type { ProductInput } from '../../services/products.ts'
import type { Category, PackUnit, Product } from '../../types'

export { matches } from '../../lib/match'
export type { ProductInput }
export const listProducts = () => read<Product[]>('products.listProducts')
export const getProduct = (id: number) => read<Product | undefined>('products.getProduct', id)
export const findByBarcode = (code: string) => read<{ product: Product; pack?: PackUnit } | undefined>('products.findByBarcode', code)
export const listCategories = () => read<Category[]>('products.listCategories')
export const saveProduct = (p: ProductInput) => write<number>('products.saveProduct', p)
export const deleteProduct = (id: number) => write<void>('products.deleteProduct', id)
export const newInternalCode = () => read<string>('products.newInternalCode')
export const saveCategory = (c: Category) => write<number>('products.saveCategory', c)
export const deleteCategory = (id: number) => write<void>('products.deleteCategory', id)
export const categoryIdByName = (name: string) => write<number | undefined>('products.categoryIdByName', name)
