// ช่องค้นหา + กล้อง + เครื่องสแกน ใช้ร่วมกันทุกหน้า
import { forwardRef, lazy, Suspense, useState } from 'react'
import { ScanLine } from 'lucide-react'
import { findByBarcode, matches } from '../services/products'
import type { PackUnit, Product } from '../types'
import { useScanner } from '../hooks'
import { beep } from '../lib/sound'
import { money } from '../lib/money'
import { stockText } from '../lib/units'
import { showError } from './ui'

const CameraScanner = lazy(() => import('./CameraScanner'))

interface Props {
  products: Product[]
  onPick: (p: Product, pack?: PackUnit) => void
  onUnknown: (code: string) => void
  scanner?: boolean
  placeholder?: string
  autoFocus?: boolean
}

const ScanSearch = forwardRef<HTMLInputElement, Props>(function ScanSearch({ products, onPick, onUnknown, scanner = true, placeholder, autoFocus = true }, ref) {
  const [q, setQ] = useState('')
  const [camera, setCamera] = useState(false)

  const scan = async (code: string) => {
    try {
      const hit = await findByBarcode(code)
      if (hit) { beep(true); onPick(hit.product, hit.pack); setQ('') }
      else { beep(false); setCamera(false); onUnknown(code) }
    } catch (e) { showError(e) }
  }
  useScanner(scan, scanner)

  const results = q.trim() ? products.filter((p) => matches(p, q)).slice(0, 20) : []
  const pick = (p: Product) => { onPick(p, p.packUnits.find((u) => u.barcode === q.trim())); setQ('') }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input ref={ref} className="input" type="search" value={q} autoFocus={autoFocus && matchMedia('(pointer: fine)').matches}
          placeholder={placeholder ?? 'ค้นหาชื่อ หรือบาร์โค้ด'} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || !q.trim()) return
            const exact = products.find((p) => p.allBarcodes.includes(q.trim()))
            if (exact) pick(exact)
            else if (results.length === 1) pick(results[0])
            else if (!results.length && /^\d{6,}$/.test(q.trim())) { onUnknown(q.trim()); setQ('') }
          }} />
        <button type="button" className={`btn shrink-0 ${camera ? 'btn-on' : 'btn-primary'}`} onClick={() => setCamera(!camera)}><ScanLine size={20} />สแกน</button>
      </div>
      {camera && scanner && (
        <Suspense fallback={<p className="card">กำลังเปิดกล้อง…</p>}>
          <CameraScanner onScan={scan} onClose={() => setCamera(false)} />
        </Suspense>
      )}
      {q.trim() && (
        <ul className="card max-h-80 divide-y overflow-y-auto !p-0">
          {results.map((p) => (
            <li key={p.id}>
              <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-blue-50" onClick={() => pick(p)}>
                <span><b>{p.name}</b><span className="block text-sm text-slate-500">{stockText(p)}</span></span>
                <b className="shrink-0">{money(p.price)}</b>
              </button>
            </li>
          ))}
          {!results.length && <li className="p-3 text-slate-500">ไม่พบสินค้า</li>}
        </ul>
      )}
    </div>
  )
})
export default ScanSearch
