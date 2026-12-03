// เงินทุกค่าเป็นจำนวนเต็ม "สตางค์" / สต็อกเป็น "หน่วยย่อย"
export interface PackUnit { name: string; qty: number; barcode?: string; price?: number }
export interface Product {
  id?: number
  name: string
  categoryId?: number
  baseUnit: string
  barcodes: string[]
  allBarcodes: string[]
  packUnits: PackUnit[]
  cost: number
  price: number
  stock: number
  minStock: number
  allowDecimal: boolean
  active: boolean
  image?: string
  updatedAt: number
}
export interface Category { id?: number; name: string; sortOrder: number }
export interface SaleItem {
  productId: number | null
  name: string
  unitLabel: string
  qty: number
  baseQty: number
  unitPrice: number
  unitCost: number // ทุนต่อหน่วยย่อย ณ เวลาขาย
  discount: number
  lineTotal: number
}
export type PayMethod = 'cash' | 'transfer'
export interface Payment { method: PayMethod; amount: number }
export interface Sale {
  id?: number
  receiptNo: string
  createdAt: number
  status: 'paid' | 'void'
  items: SaleItem[]
  subtotal: number
  discount: number
  vat: number
  total: number
  payments: Payment[]
  cashReceived: number
  change: number
  cashier?: string // โหมด LAN
  voidedBy?: string
  voidReason?: string
  voidedAt?: number
}
export type MovementType = 'SALE' | 'IN' | 'OUT' | 'ADJUST' | 'VOID_RETURN'
export interface StockMovement {
  id?: number
  productId: number
  type: MovementType
  createdAt: number
  refId?: number
  qty: number
  unitCost: number
  balanceAfter: number
  reason?: string
  note?: string
}
export interface ReceiptLine { productId: number; unitName: string; unitQty: number; qty: number; unitCost?: number }
export interface StockReceipt { id?: number; createdAt: number; supplier?: string; note?: string; lines: ReceiptLine[] }
export interface CartLine {
  key: string
  productId: number | null
  name: string
  unitLabel: string
  unitQty: number // จำนวนหน่วยย่อยต่อ 1 หน่วยขาย
  qty: number
  unitPrice: number
  discount: number
  allowDecimal: boolean
}
export interface Cart { lines: CartLine[]; discountType: 'baht' | 'percent'; discountValue: number }
export interface HeldBill { id?: number; createdAt: number; label: string; cart: Cart }
export interface Settings {
  shopName: string
  address: string
  phone: string
  taxId: string
  logo?: string
  footer: string
  paper: '58' | '80' | 'A4'
  prefix: string
  promptpayId: string
  qrOnReceipt: boolean
  vatMode: 'none' | 'included'
  allowNegative: boolean
  sound: boolean
  autoPrint: boolean
  quickKeys: number[]
  pinHash?: string
  lastBackupAt?: number
}
