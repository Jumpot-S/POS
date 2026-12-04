import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronUp, ShoppingCart } from 'lucide-react'
import ScanSearch from '../components/ScanSearch'
import ProductGrid from '../components/ProductGrid'
import ProductForm from '../components/ProductForm'
import Checkout from '../components/Checkout'
import { confirmDialog, Empty, Field, Modal, MoneyInput, NumberInput, promptDialog, run, toast } from '../components/ui'
import { addLine, addProduct, clearCart, getCart, removeLine, setCart, updateLine, useCart } from '../lib/cart'
import { lineTotal, totals } from '../lib/calc'
import { money, qtyText, round3 } from '../lib/money'
import { maxQty, remaining } from '../lib/limit'
import { beep } from '../lib/sound'
import { isStaff } from '../lib/role'
import { thDateTime } from '../lib/date'
import { getProduct } from '../services/products'
import { holdBill, listHeld, removeHeld } from '../services/sales'
import { useProducts, useSettings } from '../hooks'
import type { CartLine, PackUnit, Product } from '../types'

export default function Sale() {
  const products = useProducts()
  const settings = useSettings()
  const cart = useCart()
  const held = useLiveQuery(listHeld) ?? []
  const search = useRef<HTMLInputElement>(null)
  const [flash, setFlash] = useState('')
  const [pay, setPay] = useState(false)
  const [custom, setCustom] = useState(false)
  const [showHeld, setShowHeld] = useState(false)
  const [newCode, setNewCode] = useState<string | null>(null)
  const [editing, setEditing] = useState('')
  const [cartOpen, setCartOpen] = useState(false) // มือถือ: ตะกร้าเปิดเป็นหน้าซ้อน
  const count = round3(cart.lines.reduce((a, l) => a + l.qty, 0))
  const t = totals(cart, settings.vatMode)
  const busy = pay || custom || showHeld || newCode !== null || !!editing
  const active = (products ?? []).filter((p) => p.active)
  const stockOf = new Map((products ?? []).map((p) => [p.id, p]))
  /** จำนวนสูงสุดของรายการในตะกร้า (undefined = ไม่จำกัด) */
  const limitOf = (l: CartLine) => {
    const p = stockOf.get(l.productId ?? -1)
    return settings.allowNegative || !p ? undefined : maxQty(p, cart.lines, l)
  }
  // เช่น บิลที่พักไว้ แต่ของถูกขายไปแล้ว
  const short = cart.lines.some((l) => { const m = limitOf(l); return m !== undefined && l.qty > m })

  const add = (p: Product, pack?: PackUnit) => {
    if (!p.active) return toast('สินค้านี้ปิดขายอยู่', false)
    let qty = 1
    if (!settings.allowNegative) {
      const left = remaining(p, getCart().lines)
      const need = pack?.qty ?? 1
      if (left < need) {
        // สินค้าชั่งกิโลที่เหลือไม่ถึง 1 หน่วย ใส่เท่าที่เหลือ
        if (!pack && p.allowDecimal && left > 0) qty = left
        else {
          beep(false)
          return toast(p.stock <= 0 ? `${p.name} หมดแล้ว` : `${p.name} เหลือไม่พอ (สต็อก ${qtyText(p.stock)} ${p.baseUnit})`, false)
        }
      }
    }
    const key = addProduct(p, pack, qty)
    setFlash(key)
    setTimeout(() => setFlash((k) => (k === key ? '' : k)), 900)
    const used = getCart().lines.filter((l) => l.productId === p.id).reduce((a, l) => a + l.qty * l.unitQty, 0)
    if (settings.allowNegative && used > p.stock) toast(`สต็อก ${p.name} ไม่พอ (เหลือ ${qtyText(p.stock)} ${p.baseUnit})`, false)
  }
  const unknown = async (code: string) => {
    if (isStaff()) return toast(`ไม่พบรหัส ${code} กรุณาแจ้งเจ้าของร้าน`, false)
    if (await confirmDialog('เพิ่มสินค้าใหม่?', `ไม่พบรหัส ${code} ในระบบ`, false)) setNewCode(code)
  }
  const hold = async () => {
    if (!getCart().lines.length) return
    const label = await promptDialog('พักบิล', 'ชื่อลูกค้าหรือหมายเหตุ (เว้นว่างได้)')
    if (label === null) return
    await run(async () => { await holdBill({ createdAt: Date.now(), label, cart: getCart() }); clearCart() }, 'พักบิลแล้ว')
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (busy) return
      if (e.key === 'F2') { e.preventDefault(); search.current?.focus() }
      if (e.key === 'F8') { e.preventDefault(); void hold() }
      if (e.key === 'F12') { e.preventDefault(); if (getCart().lines.length && !short) setPay(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="grid gap-3 p-3 md:h-dvh md:grid-cols-[1fr_minmax(320px,420px)]">
      <section className="min-w-0 space-y-3 md:overflow-y-auto">
        <ScanSearch ref={search} products={active} onPick={add} onUnknown={unknown} scanner={!busy} />
        <ProductGrid allowNegative={settings.allowNegative} products={active} quickKeys={settings.quickKeys} onAdd={add} onCustom={() => setCustom(true)} />
        {products?.length === 0 && isStaff() && <Empty>ยังไม่มีสินค้า กรุณาแจ้งเจ้าของร้าน</Empty>}
        {products?.length === 0 && !isStaff() && (
          <div className="card mx-auto max-w-sm space-y-3 text-center">
            <b className="text-lg">เริ่มต้นใช้งาน</b>
            <p className="text-slate-500">เพิ่มสินค้าชิ้นแรก หรือลองเล่นด้วยข้อมูลตัวอย่างก่อน</p>
            <button className="btn btn-primary w-full" onClick={() => setNewCode('')}>เพิ่มสินค้าแรก</button>
            <Link to="/settings" className="btn w-full">โหลดข้อมูลตัวอย่าง (ในตั้งค่า)</Link>
          </div>
        )}
      </section>

      <section aria-label="ตะกร้า" className={`min-h-0 flex-col bg-card md:flex md:rounded-xl md:border md:border-slate-200 ${cartOpen ? 'fixed inset-x-0 top-0 bottom-16 z-20 flex' : 'hidden'}`}>
        <div className="flex items-center justify-between gap-2 border-b p-2">
          <button className="btn md:hidden" onClick={() => setCartOpen(false)}><ArrowLeft size={18} />เลือกต่อ</button>
          <b className="hidden md:inline">ตะกร้า ({cart.lines.length})</b>
          <div className="flex gap-2">
            {held.length > 0 && <button className="btn" onClick={() => setShowHeld(true)}>บิลที่พัก ({held.length})</button>}
            <button className="btn" disabled={!cart.lines.length} onClick={hold}>พักบิล</button>
            <button className="btn" disabled={!cart.lines.length} onClick={async () => { if (await confirmDialog('ล้างตะกร้า?')) clearCart() }}>ล้าง</button>
          </div>
        </div>
        <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
          {cart.lines.map((l) => {
            const p = stockOf.get(l.productId ?? -1)
            const used = cart.lines.filter((x) => x.productId === l.productId).reduce((a, x) => a + x.qty * x.unitQty, 0)
            return (
              <li key={l.key} className={`p-2 transition-colors ${flash === l.key ? 'bg-flash' : ''}`}>
                <div className="flex justify-between gap-2">
                  <button className="min-w-0 text-left" onClick={() => setEditing(l.key)}>
                    <b>{l.name}</b>
                    <span className="block text-sm text-slate-500">{l.unitLabel} @ {money(l.unitPrice)}{l.discount > 0 && ` · ลด ${money(l.discount)}`} ✎</span>
                    {p && used > p.stock && <span className="block text-sm text-red-600">สต็อกไม่พอ (เหลือ {qtyText(p.stock)})</span>}
                  </button>
                  <b className="shrink-0 text-lg">{money(lineTotal(l))}</b>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <button className="btn w-11" aria-label="ลด" onClick={() => (l.qty <= 1 ? removeLine(l.key) : updateLine(l.key, { qty: round3(l.qty - 1) }))}>−</button>
                  <NumberInput aria-label="จำนวน" className="!w-20 text-center font-bold" value={l.qty} limit={limitOf(l) || undefined}
                    onValue={(n) => n !== undefined && n > 0 && updateLine(l.key, { qty: l.allowDecimal ? round3(n) : Math.max(1, Math.floor(n)) })} />
                  <button className="btn w-11" aria-label="เพิ่ม" disabled={l.qty + 1 > (limitOf(l) ?? Infinity)} onClick={() => updateLine(l.key, { qty: round3(l.qty + 1) })}>＋</button>
                  <button className="btn ml-auto text-red-600" onClick={() => removeLine(l.key)}>ลบ</button>
                </div>
              </li>
            )
          })}
          {!cart.lines.length && <Empty>สแกนหรือค้นหาสินค้าเพื่อเริ่มขาย</Empty>}
        </ul>
        <div className="space-y-2 border-t p-2">
          <div className="flex items-center gap-2">
            <span className="shrink-0">ส่วนลดท้ายบิล</span>
            <NumberInput aria-label="ส่วนลดท้ายบิล" value={cart.discountValue || undefined} placeholder="0" onValue={(n) => setCart({ ...getCart(), discountValue: n ?? 0 })} />
            <button className="btn w-16 shrink-0" onClick={() => setCart({ ...cart, discountType: cart.discountType === 'baht' ? 'percent' : 'baht' })}>{cart.discountType === 'baht' ? 'บาท' : '%'}</button>
          </div>
          {t.discount > 0 && <div className="flex justify-between text-sm"><span>รวม {money(t.subtotal)}</span><span>ส่วนลด -{money(t.discount)}</span></div>}
          <div className="flex items-baseline justify-between"><b>ยอดสุทธิ</b><b className="text-5xl text-blue-800">{money(t.total)}</b></div>
          {short && <p className="font-bold text-red-600">มีรายการเกินสต็อก กรุณาลดจำนวนหรือลบออก</p>}
          <button className="btn btn-green min-h-14 w-full text-xl" disabled={!cart.lines.length || short} onClick={() => setPay(true)}>ชำระเงิน<span className="hidden md:inline"> (F12)</span></button>
        </div>
      </section>

      {/* แถบล่างบนมือถือ */}
      {!cartOpen && (cart.lines.length > 0 || held.length > 0) && (
        <div className="fixed inset-x-0 bottom-16 z-20 flex items-center gap-2 border-t bg-card p-2 shadow-[0_-4px_10px_#0001] md:hidden">
          <button className="btn min-h-14 min-w-0 flex-1 justify-between" onClick={() => setCartOpen(true)}>
            <span className="flex items-center gap-1 whitespace-nowrap"><ShoppingCart size={20} />{qtyText(count)}<ChevronUp size={18} /></span>
            <span className="text-2xl text-blue-800">{money(t.total)}</span>
          </button>
          <button className="btn btn-green min-h-14 px-5 text-xl" disabled={!cart.lines.length} onClick={() => (short ? setCartOpen(true) : setPay(true))}>ชำระเงิน</button>
        </div>
      )}
      <div className="h-16 md:hidden" />

      {pay && <Checkout onClose={() => setPay(false)} />}
      {custom && <CustomItem onClose={() => setCustom(false)} />}
      {editing && cart.lines.some((l) => l.key === editing) && <EditLine limit={limitOf(cart.lines.find((l) => l.key === editing)!)} line={cart.lines.find((l) => l.key === editing)!} onClose={() => setEditing('')} />}
      {newCode !== null && <ProductForm barcode={newCode} onClose={() => setNewCode(null)} onSaved={(id) => void run(async () => { const p = await getProduct(id); if (p) add(p) })} />}
      {showHeld && (
        <Modal title="บิลที่พักไว้" onClose={() => setShowHeld(false)}>
          <ul className="space-y-2">
            {held.map((b) => (
              <li key={b.id} className="card flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <b>{b.label || 'ไม่มีชื่อ'}</b>
                  <div className="text-sm text-slate-500">{thDateTime(b.createdAt)} · {b.cart.lines.length} รายการ · {money(totals(b.cart, settings.vatMode).total)}</div>
                </div>
                <button className="btn btn-primary" onClick={() => run(async () => {
                  if (getCart().lines.length && !(await confirmDialog('แทนที่ตะกร้าปัจจุบัน?', 'ถ้าต้องการเก็บไว้ ให้พักบิลก่อน'))) return
                  setCart(b.cart); await removeHeld(b.id!); setShowHeld(false)
                })}>เรียกคืน</button>
                <button className="btn text-red-600" onClick={async () => { if (await confirmDialog('ลบบิลที่พัก?')) await run(() => removeHeld(b.id!)) }}>ลบ</button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </div>
  )
}

function EditLine({ line, limit, onClose }: { line: CartLine; limit?: number; onClose: () => void }) {
  return (
    <Modal title={line.name} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onClose() }}>
        <Field label={`จำนวน (${line.unitLabel})`}><NumberInput limit={limit || undefined} value={line.qty} onValue={(n) => n && updateLine(line.key, { qty: line.allowDecimal ? round3(n) : Math.max(1, Math.floor(n)) })} /></Field>
        <Field label="ส่วนลดรายการ (บาท)"><MoneyInput value={line.discount} onValue={(n) => updateLine(line.key, { discount: Math.min(n ?? 0, Math.round(line.unitPrice * line.qty)) })} /></Field>
        <button className="btn btn-primary w-full">ตกลง</button>
      </form>
    </Modal>
  )
}

function CustomItem({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  const [price, setPrice] = useState<number>()
  return (
    <Modal title="สินค้าทั่วไป (ไม่ตัดสต็อก)" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault()
        if (!price) return toast('กรุณาใส่ราคา', false)
        const n = name.trim() || 'สินค้าทั่วไป'
        addLine({ key: `x:${n}:${price}`, productId: null, name: n, unitLabel: 'ชิ้น', unitQty: 1, qty: 1, unitPrice: price, discount: 0, allowDecimal: false })
        onClose()
      }}>
        <Field label="ชื่อ"><input className="input" value={name} placeholder="สินค้าทั่วไป" onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="ราคา (บาท)"><MoneyInput autoFocus value={price} onValue={setPrice} /></Field>
        <button className="btn btn-primary w-full">เพิ่มลงตะกร้า</button>
      </form>
    </Modal>
  )
}
