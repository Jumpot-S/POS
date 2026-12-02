import { useState } from 'react'
import { categoryIdByName, deleteProduct, newInternalCode, saveProduct, type ProductInput } from '../services/products'
import { useCategories, useScanner, useSettings } from '../hooks'
import { confirmDialog, Field, Modal, MoneyInput, NumberInput, promptDialog, requirePin, run, showError, toast } from './ui'
import { shrinkImage } from '../lib/files'
import { money } from '../lib/money'
import type { PackUnit, Product } from '../types'
import LabelSheet from './LabelSheet'

const blank: ProductInput = { name: '', baseUnit: 'ชิ้น', barcodes: [], packUnits: [], cost: 0, price: 0, stock: 0, minStock: 0, allowDecimal: false, active: true }

export default function ProductForm({ product, barcode, onClose, onSaved }: { product?: Product; barcode?: string; onClose: () => void; onSaved?: (id: number) => void }) {
  const [f, setF] = useState<ProductInput>(product ?? { ...blank, barcodes: barcode ? [barcode] : [] })
  const [code, setCode] = useState('')
  const [showCost, setShowCost] = useState(false)
  const [labels, setLabels] = useState('')
  const [saving, setSaving] = useState(false)
  const categories = useCategories()
  const { pinHash } = useSettings()
  const set = (patch: Partial<ProductInput>) => setF((x) => ({ ...x, ...patch }))
  const setPack = (i: number, patch: Partial<PackUnit>) => set({ packUnits: f.packUnits.map((u, j) => (j === i ? { ...u, ...patch } : u)) })
  const addCode = (c: string) => { const v = c.trim(); if (v && !f.barcodes.includes(v)) setF((x) => ({ ...x, barcodes: [...x.barcodes, v] })); setCode('') }
  useScanner(addCode)
  const costVisible = showCost || !pinHash

  const submit = async () => {
    setSaving(true)
    try {
      const input = { ...f, barcodes: code.trim() ? [...f.barcodes, code.trim()] : f.barcodes }
      const priceChanged = product && (product.price !== f.price || product.cost !== f.cost ||
        JSON.stringify(product.packUnits.map((u) => [u.name, u.price])) !== JSON.stringify(f.packUnits.map((u) => [u.name, u.price])))
      if (priceChanged && !(await requirePin('ใส่ PIN เพื่อแก้ราคา'))) return
      const id = await saveProduct(input)
      toast('บันทึกสินค้าแล้ว')
      onSaved?.(id)
      onClose()
    } catch (e) { showError(e) } finally { setSaving(false) }
  }

  return (
    <Modal title={product ? 'แก้ไขสินค้า' : 'เพิ่มสินค้า'} onClose={onClose} wide>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="ชื่อสินค้า *"><input className="input" value={f.name} autoFocus={!product} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="หมวดหมู่">
          <div className="flex gap-2">
            <select className="input" value={f.categoryId ?? ''} onChange={(e) => set({ categoryId: Number(e.target.value) || undefined })}>
              <option value="">ไม่ระบุ</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button type="button" className="btn shrink-0" onClick={async () => {
              const name = await promptDialog('ชื่อหมวดหมู่ใหม่')
              if (name) await run(async () => set({ categoryId: await categoryIdByName(name) }))
            }}>＋</button>
          </div>
        </Field>
        <Field label="หน่วยย่อย (หน่วยที่ใช้นับสต็อก) *">
          <input className="input" list="units" value={f.baseUnit} onChange={(e) => set({ baseUnit: e.target.value })} />
          <datalist id="units">{['ชิ้น', 'ขวด', 'ซอง', 'กระป๋อง', 'ฟอง', 'ถุง', 'กล่อง', 'กก.'].map((u) => <option key={u} value={u} />)}</datalist>
        </Field>
        <Field label="ราคาขายปลีก (บาท)"><MoneyInput value={f.price} onValue={(n) => set({ price: n ?? 0 })} /></Field>

        <div className="md:col-span-2">
          <span className="label">บาร์โค้ด (หน่วยย่อย)</span>
          <div className="mb-2 flex flex-wrap gap-2">
            {f.barcodes.map((b) => (
              <span key={b} className="flex items-center gap-1 rounded-lg bg-slate-100 pl-3">
                {b}
                <button type="button" className="min-h-11 px-2" title="พิมพ์สติกเกอร์" onClick={() => setLabels(b)}>🖨️</button>
                <button type="button" className="min-h-11 px-2" title="ลบ" onClick={() => set({ barcodes: f.barcodes.filter((x) => x !== b) })}>✕</button>
              </span>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <input className="input !w-auto grow" placeholder="พิมพ์หรือสแกนบาร์โค้ด" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCode(code) } }} />
            <button type="button" className="btn" onClick={() => addCode(code)}>เพิ่ม</button>
            <button type="button" className="btn" onClick={() => run(async () => addCode(await newInternalCode()))}>สร้างรหัสภายใน</button>
          </div>
        </div>

        <div className="space-y-2 md:col-span-2">
          <span className="label">หน่วยบรรจุ (แพ็ค / ลัง / แผง)</span>
          {f.packUnits.map((u, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border p-2 md:grid-cols-[1fr_1fr_1.5fr_1fr_auto]">
              <Field label="ชื่อหน่วย"><input className="input" value={u.name} onChange={(e) => setPack(i, { name: e.target.value })} /></Field>
              <Field label={`จำนวน (${f.baseUnit})`}><NumberInput value={u.qty || undefined} onValue={(n) => setPack(i, { qty: n ?? 0 })} /></Field>
              <Field label="บาร์โค้ด (ถ้ามี)"><input className="input" value={u.barcode ?? ''} onChange={(e) => setPack(i, { barcode: e.target.value })} /></Field>
              <Field label="ราคาขาย"><MoneyInput value={u.price} placeholder={money(Math.round(f.price * u.qty))} onValue={(n) => setPack(i, { price: n })} /></Field>
              <button type="button" className="btn self-end" onClick={() => set({ packUnits: f.packUnits.filter((_, j) => j !== i) })}>ลบ</button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {([['แพ็ค', 6], ['ลัง', 24], ['แผง', 30]] as const).map(([name, qty]) => (
              <button key={name} type="button" className="btn" disabled={f.packUnits.some((u) => u.name === name)} onClick={() => set({ packUnits: [...f.packUnits, { name, qty }] })}>＋ {name}</button>
            ))}
            <button type="button" className="btn" onClick={() => set({ packUnits: [...f.packUnits, { name: '', qty: 0 }] })}>＋ หน่วยอื่น</button>
          </div>
        </div>

        {costVisible ? (
          <>
            <Field label={`ทุนต่อ ${f.baseUnit} (บาท)`}><MoneyInput value={f.cost} onValue={(n) => set({ cost: n ?? 0 })} /></Field>
            {f.packUnits.filter((u) => u.qty > 0).slice(-1).map((u) => (
              <Field key={u.name} label={`หรือกรอกทุนต่อ${u.name} ระบบหารให้`}><MoneyInput value={undefined} onValue={(n) => n !== undefined && set({ cost: Math.round(n / u.qty) })} /></Field>
            ))}
          </>
        ) : (
          <button type="button" className="btn" onClick={async () => setShowCost(await requirePin())}>🔒 ดู/แก้ราคาทุน</button>
        )}
        {!product && <Field label={`สต็อกเริ่มต้น (${f.baseUnit})`}><NumberInput value={f.stock} onValue={(n) => set({ stock: n ?? 0 })} /></Field>}
        <Field label="จุดแจ้งเตือนใกล้หมด"><NumberInput value={f.minStock} onValue={(n) => set({ minStock: n ?? 0 })} /></Field>

        <Field label="รูปสินค้า (ถ้ามี)">
          <input type="file" accept="image/*" className="input py-2" onChange={(e) => { const file = e.target.files?.[0]; if (file) void run(async () => set({ image: await shrinkImage(file) })) }} />
        </Field>
        {f.image && <div className="flex items-center gap-2"><img src={f.image} alt="" className="h-16 w-16 rounded object-cover" /><button type="button" className="btn" onClick={() => set({ image: undefined })}>ลบรูป</button></div>}
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={f.allowDecimal} onChange={(e) => set({ allowDecimal: e.target.checked })} /> ขายทศนิยมได้ (ชั่งกิโล)</label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={f.active} onChange={(e) => set({ active: e.target.checked })} /> เปิดขาย</label>
      </div>

      <div className="mt-4 flex gap-2">
        {product && (
          <button type="button" className="btn text-red-600" onClick={async () => {
            if (await requirePin() && await confirmDialog('ลบสินค้านี้?', product.name) && await run(() => deleteProduct(product.id!), 'ลบแล้ว')) onClose()
          }}>ลบ</button>
        )}
        <button type="button" className="btn btn-primary grow" disabled={saving} onClick={submit}>บันทึก</button>
      </div>
      {labels && <LabelSheet code={labels} name={f.name} price={f.price} onClose={() => setLabels('')} />}
    </Modal>
  )
}
