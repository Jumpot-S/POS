// รูปสินค้า ถ้าไม่มีรูปใช้พยางค์แรกบนพื้นสีตามหมวด
import { initial } from '../lib/smart'
import type { Product } from '../types'

const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16']

export default function Avatar({ product: p, className = '', contain }: { product: Product; className?: string; contain?: boolean }) {
  if (p.image) return <img src={p.image} alt="" className={`rounded-xl ${contain ? 'object-contain' : 'object-cover'} ${className}`} />
  const c = colors[(p.categoryId ?? 0) % colors.length]
  return (
    <span aria-hidden className={`grid place-items-center rounded-xl font-bold ${className}`} style={{ background: `color-mix(in srgb, ${c} 18%, var(--color-card))`, color: `color-mix(in srgb, ${c} 55%, var(--color-slate-900))` }}>
      {initial(p.name)}
    </span>
  )
}
