// แถบหมวดหมู่ + การ์ดสินค้า แตะเพื่อใส่ตะกร้า
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Minus, Plus, Star } from 'lucide-react'
import Avatar from './Avatar'
import { soldSince } from '../services/stock'
import { bestSellers } from '../lib/smart'
import { DAY, startOfDay } from '../lib/date'
import { useCategories } from '../hooks'
import { removeLine, updateLine, useCart } from '../lib/cart'
import { money, qtyText, round3 } from '../lib/money'
import { remaining } from '../lib/limit'
import { packPrice } from '../lib/units'
import type { PackUnit, Product } from '../types'

const ALL = 'all', QUICK = 'quick', NONE = 'none'
let remembered = '' // จำหมวดที่เลือกไว้เมื่อสลับหน้า

interface Props {
  products: Product[]
  quickKeys: number[]
  onAdd: (p: Product, pack?: PackUnit) => void
  onCustom: () => void
  allowNegative: boolean
}

export default function ProductGrid({ products, quickKeys, onAdd, onCustom, allowNegative }: Props) {
  const categories = useCategories()
  const cart = useCart()
  const [picked, setPicked] = useState(remembered)

  // ไม่ได้ตั้งปุ่มลัดเอง = จัดจากยอดขาย 30 วันก่อนวันนี้ (ลำดับไม่ขยับระหว่างวัน)
  const today = startOfDay(Date.now())
  const recent = useLiveQuery(() => soldSince(today - 30 * DAY, today), [today])
  const ids = quickKeys.length ? quickKeys : bestSellers(recent?.sold ?? {})
  const quick = ids.flatMap((id) => products.find((p) => p.id === id && p.active) ?? [])
  const known = new Set(categories.map((c) => c.id))
  const inCategory = (id?: number) => products.filter((p) => (id === undefined ? !known.has(p.categoryId) : p.categoryId === id))
  const uncategorised = inCategory(undefined)

  const tabs = [
    ...(quick.length ? [{ key: QUICK, label: 'ขายบ่อย', items: quick }] : []),
    { key: ALL, label: 'ทั้งหมด', items: products },
    ...categories.map((c) => ({ key: String(c.id), label: c.name, items: inCategory(c.id) })),
    ...(categories.length && uncategorised.length ? [{ key: NONE, label: 'ไม่ระบุหมวด', items: uncategorised }] : []),
  ]
  const tab = tabs.find((t) => t.key === picked) ?? tabs[0]

  return (
    <div className="space-y-2">
      <div className="sticky top-0 z-10 -mx-3 flex gap-2 overflow-x-auto bg-slate-100 px-3 py-1" role="tablist" aria-label="หมวดหมู่">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={t === tab} className={`btn shrink-0 whitespace-nowrap ${t === tab ? 'btn-primary' : ''}`}
            onClick={() => { remembered = t.key; setPicked(t.key) }}>
            {t.key === QUICK && <Star size={16} fill="currentColor" />}{t.label} <span className="text-xs font-normal opacity-70">{t.items.length}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2 md:grid-cols-[repeat(auto-fill,minmax(140px,1fr))]">
        {tab.items.map((p) => {
          const lines = cart.lines.filter((l) => l.productId === p.id)
          const count = round3(lines.reduce((a, l) => a + l.qty, 0))
          const last = lines.at(-1)
          const left = allowNegative ? Infinity : remaining(p, cart.lines)
          const locked = p.allowDecimal ? left <= 0 : left < 1
          const out = !allowNegative && p.stock <= 0
          return (
            <div key={p.id} className={`relative flex flex-col overflow-hidden rounded-2xl border shadow-sm bg-card ${count ? 'border-blue-700 ring-2 ring-blue-700' : 'border-slate-200'}`}>
              <button type="button" disabled={locked} className={`flex flex-1 flex-col items-center p-1 text-center leading-tight transition-transform active:scale-[.97] active:bg-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100 ${locked ? 'opacity-50' : ''}`} onClick={() => onAdd(p)}>
                <Avatar product={p} className="h-20 w-full text-3xl" contain />
                <span className="mt-1 line-clamp-2 text-sm font-bold">{p.name}</span>
                <span className="text-lg font-bold text-blue-800">{money(p.price)}</span>
                {locked
                  ? <span className="rounded bg-red-600 px-2 text-sm font-bold text-white">{out ? 'หมด' : 'ครบสต็อกแล้ว'}</span>
                  : <span className={`text-xs ${p.stock <= p.minStock ? 'text-red-600' : 'text-slate-500'}`}>เหลือ {qtyText(p.stock)} {p.baseUnit}</span>}
              </button>
              {p.packUnits.map((u) => (
                <button key={u.name} type="button" disabled={left < u.qty} className="min-h-11 border-t text-sm font-bold active:bg-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400" onClick={() => onAdd(p, u)}>
                  +{u.name} {money(packPrice(p, u))}
                </button>
              ))}
              {last && (
                <>
                  <span className="pointer-events-none absolute top-1 right-1 min-w-7 rounded-full bg-blue-700 px-2 py-0.5 text-center font-bold text-white">{qtyText(count)}</span>
                  <button type="button" aria-label={`ลด ${p.name}`} className="absolute top-0 left-0 grid size-11 place-items-center rounded-br-xl bg-slate-800/80 text-2xl text-white"
                    onClick={() => (last.qty <= 1 ? removeLine(last.key) : updateLine(last.key, { qty: round3(last.qty - 1) }))}><Minus size={22} /></button>
                </>
              )}
            </div>
          )
        })}
        <button type="button" className="btn min-h-28 flex-col border-dashed" onClick={onCustom}><Plus />สินค้าทั่วไป</button>
      </div>
    </div>
  )
}
