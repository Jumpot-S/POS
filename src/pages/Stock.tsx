import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import ScanSearch from '../components/ScanSearch'
import ProductForm from '../components/ProductForm'
import { confirmDialog, Empty, Field, Modal, MoneyInput, NumberInput, run, toast } from '../components/ui'
import { adjustStock, issueStock, listMovements, receiveStock, soldSince } from '../services/stock'
import { reorderList, type Reorder } from '../lib/smart'
import { Lightbulb } from 'lucide-react'
import { useProducts } from '../hooks'
import { money, qtyText, round3 } from '../lib/money'
import { stockText } from '../lib/units'
import { DAY, dayKey, fromDayKey, startOfDay, thDateTime } from '../lib/date'
import type { MovementType, PackUnit, Product, ReceiptLine } from '../types'

type Tab = 'in' | 'out' | 'count' | 'history'
const tabs: [Tab, string][] = [['in', 'รับเข้า'], ['out', 'เบิกออก'], ['count', 'ตรวจนับ'], ['history', 'ประวัติ']]

export default function Stock() {
  const [tab, setTab] = useState<Tab>('in')
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-3">
      <div className="grid grid-cols-4 gap-2">
        {tabs.map(([k, label]) => <button key={k} className={`btn ${tab === k ? 'btn-on' : ''}`} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {tab === 'history' ? <History /> : <Operation key={tab} mode={tab} />}
    </div>
  )
}

interface Line { productId: number; unitName: string; unitQty: number; qty: number; packCost?: number }
const reasons = ['ชำรุด', 'หมดอายุ', 'ใช้เอง', 'คืนผู้จำหน่าย', 'อื่นๆ']

function Operation({ mode }: { mode: 'in' | 'out' | 'count' }) {
  const products = useProducts() ?? []
  const byId = new Map(products.map((p) => [p.id!, p]))
  const [lines, setLines] = useState<Line[]>([])
  const [current, setCurrent] = useState<number>()
  const [newCode, setNewCode] = useState<string | null>(null)
  const [supplier, setSupplier] = useState('')
  const [note, setNote] = useState('')
  const [reason, setReason] = useState(reasons[0])
  const [busy, setBusy] = useState(false)

  /** สแกน/เลือกสินค้า: มีอยู่แล้ว = +1 ของหน่วยนั้น */
  const pick = (p: Product, pack?: PackUnit) => {
    const unitName = pack?.name ?? p.baseUnit, unitQty = pack?.qty ?? 1
    setCurrent(p.id)
    setLines((old) => {
      const i = old.findIndex((l) => l.productId === p.id && l.unitName === unitName)
      if (i >= 0) return old.map((l, j) => (j === i ? { ...l, qty: round3(l.qty + 1) } : l))
      return [{ productId: p.id!, unitName, unitQty, qty: 1 }, ...old]
    })
  }
  const patch = (i: number, v: Partial<Line>) => setLines((old) => old.map((l, j) => (j === i ? { ...l, ...v } : l)))
  const countTotal = (id: number) => round3(lines.filter((l) => l.productId === id).reduce((a, l) => a + l.qty * l.unitQty, 0))

  const submit = async () => {
    const title = { in: 'ยืนยันรับสินค้าเข้า?', out: 'ยืนยันเบิกออก?', count: 'ยืนยันปรับยอดตามที่นับ?' }[mode]
    if (!(await confirmDialog(title, `${lines.length} รายการ`, false))) return
    setBusy(true)
    const data: ReceiptLine[] = lines.map((l) => ({ productId: l.productId, unitName: l.unitName, unitQty: l.unitQty, qty: l.qty, unitCost: l.packCost }))
    const ok = await run(() => {
      if (mode === 'in') return receiveStock(data, supplier.trim(), note.trim())
      if (mode === 'out') return issueStock(data, reason, note.trim())
      return adjustStock([...new Set(lines.map((l) => l.productId))].map((id) => ({ productId: id, qty: countTotal(id) })), note.trim())
    }, 'บันทึกแล้ว')
    setBusy(false)
    if (ok) { setLines([]); setNote(''); setSupplier('') }
  }

  return (
    <>
      <ScanSearch products={products} onPick={pick} scanner={newCode === null}
        onUnknown={async (code) => { if (await confirmDialog('เพิ่มสินค้าใหม่?', `ไม่พบรหัส ${code}`, false)) setNewCode(code) }} />
      {mode === 'count' && <p className="text-sm text-slate-500">สแกนนับทีละชิ้น หรือพิมพ์จำนวนที่นับได้ (หลายหน่วยของสินค้าเดียวกันจะถูกรวมกัน)</p>}
      {!lines.length && <Empty>สแกนหรือค้นหาสินค้าที่ต้องการ{tabs.find(([k]) => k === mode)![1]}</Empty>}
      {!lines.length && mode === 'in' && <Suggestions products={products} onAdd={(r) => {
        setCurrent(r.product.id)
        setLines([{ productId: r.product.id!, unitName: r.pack?.name ?? r.product.baseUnit, unitQty: r.pack?.qty ?? 1, qty: r.qty }])
      }} />}

      {lines.map((l, i) => {
        const p = byId.get(l.productId)
        if (!p) return null
        const units = [{ name: p.baseUnit, qty: 1 }, ...p.packUnits]
        const base = round3(l.qty * l.unitQty)
        const after = mode === 'in' ? p.stock + base : mode === 'out' ? p.stock - base : countTotal(l.productId)
        return (
          <div key={`${l.productId}:${l.unitName}`} className={`card space-y-2 ${current === l.productId ? 'ring-2 ring-blue-500' : ''}`}>
            <div className="flex justify-between gap-2">
              <div><b>{p.name}</b><div className="text-sm text-slate-500">คงเหลือ {stockText(p)}</div></div>
              <button className="btn text-red-600" onClick={() => setLines(lines.filter((_, j) => j !== i))}>ลบ</button>
            </div>
            <div className="flex flex-wrap gap-2">
              {units.map((u) => (
                <button key={u.name} className={`btn min-w-20 text-lg ${l.unitName === u.name ? 'btn-on' : ''}`}
                  onClick={() => {
                    if (lines.some((x, j) => j !== i && x.productId === l.productId && x.unitName === u.name)) return toast('มีรายการหน่วยนี้อยู่แล้ว', false)
                    patch(i, { unitName: u.name, unitQty: u.qty, packCost: undefined })
                  }}>{u.name}</button>
              ))}
            </div>
            <div className="grid grid-cols-[auto_1fr_auto] gap-2">
              <button className="btn w-11" onClick={() => patch(i, { qty: Math.max(0, round3(l.qty - 1)) })}>−</button>
              <NumberInput aria-label="จำนวน" className="text-center text-xl font-bold" value={l.qty} onValue={(n) => patch(i, { qty: n ?? 0 })} />
              <button className="btn w-11" onClick={() => patch(i, { qty: round3(l.qty + 1) })}>＋</button>
            </div>
            {mode === 'in' && (
              <div className="grid grid-cols-2 gap-2">
                <Field label={`ทุนต่อ${l.unitName} (เว้นว่าง = เท่าเดิม)`}><MoneyInput value={l.packCost} onValue={(n) => patch(i, { packCost: n })} /></Field>
                {l.unitQty > 1 && <Field label={`ทุนต่อ${p.baseUnit}`}><MoneyInput value={l.packCost === undefined ? undefined : Math.round(l.packCost / l.unitQty)} onValue={(n) => patch(i, { packCost: n === undefined ? undefined : Math.round(n * l.unitQty) })} /></Field>}
              </div>
            )}
            <div className="rounded-lg bg-blue-50 p-2 font-bold">
              {qtyText(l.qty)} {l.unitName}{l.unitQty > 1 && ` × ${l.unitQty} = ${qtyText(base)} ${p.baseUnit}`} → {mode === 'count' ? 'นับได้รวม' : 'คงเหลือใหม่'} {qtyText(after)} {p.baseUnit}
              {mode === 'count' && ` (ต่าง ${after - p.stock >= 0 ? '+' : ''}${qtyText(after - p.stock)})`}
            </div>
          </div>
        )
      })}

      {lines.length > 0 && (
        <div className="card space-y-2">
          {mode === 'in' && <Field label="ผู้จำหน่าย (ถ้ามี)"><input className="input" value={supplier} onChange={(e) => setSupplier(e.target.value)} /></Field>}
          {mode === 'out' && <Field label="เหตุผล"><select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>{reasons.map((r) => <option key={r}>{r}</option>)}</select></Field>}
          <Field label="หมายเหตุ"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {mode === 'in' && lines.some((l) => l.packCost !== undefined) && <div className="text-right">มูลค่ารับเข้า (เฉพาะที่กรอกทุน) {money(lines.reduce((a, l) => a + Math.round((l.packCost ?? 0) * l.qty), 0))}</div>}
          <button className="btn btn-green min-h-14 w-full text-lg" disabled={busy} onClick={submit}>ยืนยัน {lines.length} รายการ</button>
        </div>
      )}
      {newCode !== null && <ProductForm barcode={newCode} onClose={() => setNewCode(null)} />}
    </>
  )
}

function Suggestions({ products, onAdd }: { products: Product[]; onAdd: (r: Reorder) => void }) {
  const today = startOfDay(Date.now())
  const recent = useLiveQuery(() => soldSince(today - 30 * DAY), [today])
  if (!recent || !products.length) return null
  const list = reorderList(products, recent.sold, recent.firstSaleAt, Date.now()).slice(0, 20)
  return (
    <section className="card space-y-1">
      <h2 className="flex items-center gap-2 font-bold"><Lightbulb size={18} />ควรสั่งเพิ่ม</h2>
      <p className="text-sm text-slate-500">คำนวณจากยอดขาย 30 วันล่าสุด ให้พอขายราว 14 วัน · แตะเพื่อใส่ในใบรับเข้าเมื่อของมาถึง</p>
      {!list.length && <p className="py-2 text-center">ตอนนี้ยังไม่มีสินค้าใกล้หมด</p>}
      <ul className="divide-y">
        {list.map((r) => (
          <li key={r.product.id}>
            <button className="flex min-h-14 w-full items-center justify-between gap-2 py-1 text-left" onClick={() => onAdd(r)}>
              <span className="min-w-0">
                <b>{r.product.name}</b>
                <span className="block text-sm text-red-600">
                  {r.product.stock <= 0 ? 'หมดแล้ว' : `เหลือ ${qtyText(r.product.stock)} ${r.product.baseUnit}${r.daysLeft === null ? '' : r.daysLeft < 1 ? ' · จะหมดวันนี้' : ` · พอขายอีก ~${r.daysLeft} วัน`}`}
                </span>
              </span>
              <b className="shrink-0 rounded-full bg-blue-50 px-3 py-1 text-blue-800">สั่ง {r.qty} {r.pack?.name ?? r.product.baseUnit}</b>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

const typeLabel: Record<MovementType, string> = { SALE: 'ขาย', IN: 'รับเข้า', OUT: 'เบิกออก', ADJUST: 'ปรับยอด', VOID_RETURN: 'คืนจากบิลยกเลิก' }

function History() {
  const products = useProducts() ?? []
  const byId = new Map(products.map((p) => [p.id!, p]))
  const [productId, setProductId] = useState(0)
  const [type, setType] = useState<MovementType | ''>('')
  const [from, setFrom] = useState(dayKey(Date.now() - 30 * DAY))
  const [to, setTo] = useState(dayKey(Date.now()))
  const [open, setOpen] = useState<Product>()
  const rows = useLiveQuery(() => listMovements({
    productId: productId || undefined, type: type || undefined, limit: 300,
    range: { from: from ? fromDayKey(from) : 0, to: to ? fromDayKey(to) + DAY : Number.MAX_SAFE_INTEGER },
  }), [productId, type, from, to])

  return (
    <>
      <div className="card grid grid-cols-2 gap-2">
        <Field label="สินค้า"><select className="input" value={productId} onChange={(e) => setProductId(Number(e.target.value))}><option value={0}>ทั้งหมด</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="ประเภท"><select className="input" value={type} onChange={(e) => setType(e.target.value as MovementType | '')}><option value="">ทั้งหมด</option>{Object.entries(typeLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="ตั้งแต่"><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="ถึง"><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      {rows?.length === 0 && <Empty>ไม่มีรายการในช่วงนี้</Empty>}
      <ul className="card divide-y !p-0">
        {rows?.map((m) => {
          const p = byId.get(m.productId)
          return (
            <li key={m.id}>
              <button className="flex w-full justify-between gap-2 p-2 text-left" onClick={() => setOpen(p)}>
                <span className="min-w-0">
                  <b>{p?.name ?? 'สินค้าที่ลบแล้ว'}</b>
                  <span className="block text-sm text-slate-500">{thDateTime(m.createdAt)} · {typeLabel[m.type]}{m.reason && ` · ${m.reason}`}{m.note && ` · ${m.note}`}</span>
                </span>
                <span className="shrink-0 text-right">
                  <b className={m.qty < 0 ? 'text-red-600' : 'text-emerald-700'}>{m.qty > 0 && '+'}{qtyText(m.qty)}</b>
                  <span className="block text-sm text-slate-500">เหลือ {qtyText(m.balanceAfter)}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {rows?.length === 300 && <p className="text-center text-sm text-slate-500">แสดง 300 รายการล่าสุด ปรับตัวกรองเพื่อดูเพิ่ม</p>}
      {open && <Modal title={open.name} onClose={() => setOpen(undefined)}><p className="text-xl">คงเหลือ {stockText(open)}</p></Modal>}
    </>
  )
}
