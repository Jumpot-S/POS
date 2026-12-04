import { useState } from 'react'
import { Plus, ScanLine } from 'lucide-react'
import Avatar from '../components/Avatar'
import ProductForm from '../components/ProductForm'
import ScanSearch from '../components/ScanSearch'
import { Empty, Modal, requirePin, run } from '../components/ui'
import { matches } from '../services/products'
import { downloadTemplate, exportProducts, importProducts } from '../services/excel'
import { useCategories, useProducts } from '../hooks'
import { money } from '../lib/money'
import { stockText } from '../lib/units'
import { isStaff } from '../lib/role'
import type { Product } from '../types'

export default function Products() {
  const products = useProducts()
  const categories = useCategories()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState(0)
  const [low, setLow] = useState(false)
  const [editing, setEditing] = useState<{ product?: Product; barcode?: string }>()
  const [result, setResult] = useState('')
  const [scan, setScan] = useState(false)
  const list = (products ?? []).filter((p) => matches(p, q) && (!cat || p.categoryId === cat) && (!low || p.stock <= p.minStock))

  return (
    <div className="mx-auto max-w-4xl space-y-3 p-3">
      <div className={isStaff() ? 'hidden' : 'flex flex-wrap gap-2'}>
        <button className="btn btn-primary" onClick={() => setEditing({})}><Plus size={20} />เพิ่มสินค้า</button>
        <button className="btn" onClick={() => setScan(!scan)}><ScanLine size={20} />สแกนเพิ่ม/ค้นหา</button>
        <label className="btn cursor-pointer">นำเข้า Excel
          <input type="file" accept=".xlsx,.xls,.csv" hidden onChange={async (e) => {
            const input = e.target, file = input.files?.[0]
            if (!file || !(await requirePin('ใส่ PIN เพื่อนำเข้าสินค้า'))) { input.value = ''; return }
            await run(async () => {
              const r = await importProducts(file)
              setResult(`เพิ่มใหม่ ${r.added} · อัปเดต ${r.updated} · ผิดพลาด ${r.errors.length}\n${r.errors.slice(0, 30).join('\n')}`)
            })
            input.value = ''
          }} />
        </label>
        <button className="btn" onClick={async () => { if (await requirePin()) await run(exportProducts) }}>ส่งออก Excel</button>
        <button className="btn" onClick={() => run(downloadTemplate)}>Template</button>
      </div>
      {/* เครื่องสแกนทำงานตลอด ส่วนกล่องค้นหา/กล้องแสดงเมื่อกดปุ่ม */}
      <div className={scan ? '' : 'hidden'}>
        <ScanSearch autoFocus={false} products={products ?? []} scanner={!editing && !isStaff()} onPick={(p) => setEditing({ product: p })} onUnknown={(barcode) => setEditing({ barcode })} />
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_auto_auto]">
        <input className="input col-span-2 md:col-span-1" type="search" placeholder="ค้นหาชื่อหรือบาร์โค้ด" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={cat} onChange={(e) => setCat(Number(e.target.value))}>
          <option value={0}>ทุกหมวด</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className={`btn ${low ? 'btn-on' : ''}`} onClick={() => setLow(!low)}>ใกล้หมด</button>
      </div>
      {products && !list.length && <Empty>{products.length ? 'ไม่พบสินค้าตามเงื่อนไข' : 'ยังไม่มีสินค้า กด "เพิ่มสินค้า" หรือโหลดข้อมูลตัวอย่างในหน้าตั้งค่า'}</Empty>}
      <ul className="card divide-y !p-0">
        {list.map((p) => (
          <li key={p.id}>
            <button className="flex w-full items-center gap-3 p-2 text-left hover:bg-blue-50" disabled={isStaff()} onClick={() => setEditing({ product: p })}>
              <Avatar product={p} className="size-12 shrink-0 text-base" />
              <span className="min-w-0 flex-1">
                <b>{p.name}</b>{!p.active && <span className="ml-2 text-xs text-slate-500">(ปิดขาย)</span>}
                <span className={`block text-sm ${p.stock <= p.minStock ? 'text-red-600' : 'text-slate-500'}`}>{stockText(p)}</span>
              </span>
              <b className="shrink-0">{money(p.price)}</b>
            </button>
          </li>
        ))}
      </ul>
      {editing && <ProductForm {...editing} onClose={() => setEditing(undefined)} />}
      {result && <Modal title="ผลการนำเข้า" onClose={() => setResult('')}><p className="whitespace-pre-line">{result}</p></Modal>}
    </div>
  )
}
