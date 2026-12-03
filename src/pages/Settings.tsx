import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { confirmDialog, Field, promptDialog, requirePin, run, toast } from '../components/ui'
import { getSettings, hashPin, saveSettings } from '../services/settings'
import { clearAll, exportData, importData } from '../services/backup'
import { loadSample } from '../services/seed'
import { deleteCategory, saveCategory } from '../services/products'
import { useCategories, useProducts, useSettings } from '../hooks'
import { download, shrinkImage } from '../lib/files'
import { clearCart } from '../lib/cart'
import { session } from '../lib/role'
import { dayKey, thDateTime } from '../lib/date'
import type { Settings } from '../types'

export default function SettingsPage() {
  const navigate = useNavigate()
  const [unlocked, setUnlocked] = useState(false)
  const [asked, setAsked] = useState(0)
  useEffect(() => {
    let live = true
    // หน่วง 0ms กัน StrictMode เปิดหน้าต่าง PIN ซ้ำ
    const t = setTimeout(async () => { const ok = await requirePin(); if (!live) return; if (ok) setUnlocked(true); else navigate('/more') })
    return () => { live = false; clearTimeout(t) }
  }, [asked]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!unlocked) return <div className="p-6 text-center"><button className="btn" onClick={() => setAsked(asked + 1)}>🔒 ใส่ PIN</button></div>
  return <Body />
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="card space-y-3"><h2 className="text-lg font-bold">{title}</h2>{children}</section>
)

function Body() {
  const saved = useSettings()
  const products = useProducts() ?? []
  const categories = useCategories()
  const [f, setF] = useState<Settings>()
  const [busy, setBusy] = useState(false)
  useEffect(() => { void getSettings().then(setF) }, [])
  if (!f) return null

  // บันทึกทันทีเมื่อแก้
  const set = (patch: Partial<Settings>) => { setF({ ...f, ...patch }); void run(() => saveSettings(patch)) }
  const text = (key: 'shopName' | 'phone' | 'taxId' | 'prefix' | 'promptpayId', label: string, placeholder = '') => (
    <Field label={label}><input className="input" value={f[key]} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value })} /></Field>
  )
  const check = (key: 'qrOnReceipt' | 'allowNegative' | 'sound' | 'autoPrint', label: string) => (
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={f[key]} onChange={(e) => set({ [key]: e.target.checked })} />{label}</label>
  )
  const reload = async () => { clearCart(); setF(await getSettings()) }
  const work = async (fn: () => Promise<unknown>, msg: string) => { setBusy(true); if (await run(fn, msg)) await reload(); setBusy(false) }

  const setPin = async () => {
    const a = await promptDialog('ตั้ง PIN ใหม่', 'ตัวเลข 4–6 หลัก')
    if (a === null) return
    if (!/^\d{4,6}$/.test(a)) return toast('PIN ต้องเป็นตัวเลข 4–6 หลัก', false)
    if ((await promptDialog('ยืนยัน PIN อีกครั้ง')) !== a) return toast('PIN ไม่ตรงกัน', false)
    const pinHash = await hashPin(a)
    set({ pinHash })
    toast('ตั้ง PIN แล้ว')
  }

  return (
    <div className="mx-auto max-w-2xl space-y-3 p-3">
      <h1 className="text-xl font-bold">ตั้งค่า <span className="text-sm font-normal text-slate-500">(บันทึกอัตโนมัติ)</span></h1>
      <Section title="ข้อมูลร้านและใบเสร็จ">
        {text('shopName', 'ชื่อร้าน')}
        <Field label="ที่อยู่"><textarea className="input py-2" rows={2} value={f.address} onChange={(e) => set({ address: e.target.value })} /></Field>
        {text('phone', 'เบอร์โทร')}
        {text('taxId', 'เลขผู้เสียภาษี (ถ้ามี)')}
        <Field label="โลโก้"><input type="file" accept="image/*" className="input py-2" onChange={(e) => { const file = e.target.files?.[0]; if (file) void run(async () => set({ logo: await shrinkImage(file, 60_000) })) }} /></Field>
        {f.logo && <div className="flex items-center gap-2"><img src={f.logo} alt="" className="h-16" /><button className="btn" onClick={() => set({ logo: undefined })}>ลบโลโก้</button></div>}
        <Field label="ข้อความท้ายใบเสร็จ"><textarea className="input py-2" rows={2} value={f.footer} onChange={(e) => set({ footer: e.target.value })} /></Field>
        <Field label="ขนาดกระดาษ"><select className="input" value={f.paper} onChange={(e) => set({ paper: e.target.value as Settings['paper'] })}><option value="58">58 มม.</option><option value="80">80 มม.</option><option value="A4">A4</option></select></Field>
        {text('prefix', 'Prefix เลขใบเสร็จ', 'R')}
        {text('promptpayId', 'พร้อมเพย์ (เบอร์โทร หรือเลขบัตรประชาชน)')}
        {check('qrOnReceipt', 'แสดง QR พร้อมเพย์บนใบเสร็จ')}
        <Field label="VAT"><select className="input" value={f.vatMode} onChange={(e) => set({ vatMode: e.target.value as Settings['vatMode'] })}><option value="none">ไม่มี VAT</option><option value="included">ราคารวม VAT 7% (แสดงแยกยอด)</option></select></Field>
      </Section>

      <Section title="การขาย">
        {check('allowNegative', 'อนุญาตขายสต็อกติดลบ')}
        {check('sound', 'เปิดเสียงบี๊บ')}
        {check('autoPrint', 'พิมพ์ใบเสร็จอัตโนมัติหลังขาย')}
      </Section>

      <Section title="ปุ่มลัดหน้าขาย">
        <div className="flex flex-wrap gap-2">
          {f.quickKeys.map((id) => {
            const p = products.find((x) => x.id === id)
            return p && <button key={id} className="btn" onClick={() => set({ quickKeys: f.quickKeys.filter((x) => x !== id) })}>{p.name} ✕</button>
          })}
        </div>
        <select className="input" value="" onChange={(e) => e.target.value && set({ quickKeys: [...f.quickKeys, Number(e.target.value)] })}>
          <option value="">＋ เพิ่มปุ่มลัด…</option>
          {products.filter((p) => p.active && !f.quickKeys.includes(p.id!)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Section>

      <Section title="หมวดหมู่">
        {categories.map((c) => (
          <div key={c.id} className="flex gap-2">
            <span className="flex min-h-11 flex-1 items-center">{c.name}</span>
            <button className="btn" onClick={async () => { const name = await promptDialog('เปลี่ยนชื่อหมวด', c.name); if (name) await run(() => saveCategory({ ...c, name })) }}>แก้ไข</button>
            <button className="btn text-red-600" onClick={async () => { if (await confirmDialog('ลบหมวดหมู่?', c.name)) await run(() => deleteCategory(c.id!)) }}>ลบ</button>
          </div>
        ))}
        <button className="btn" onClick={async () => { const name = await promptDialog('ชื่อหมวดหมู่ใหม่'); if (name) await run(() => saveCategory({ name, sortOrder: categories.length })) }}>＋ เพิ่มหมวด</button>
      </Section>

      {!session.role && <Section title="PIN เจ้าของร้าน">
        <p className="text-sm text-slate-500">ใช้เมื่อยกเลิกบิล ดูต้นทุน/กำไร แก้ราคา และเข้าหน้าตั้งค่า</p>
        <div className="flex gap-2">
          <button className="btn btn-primary" onClick={setPin}>{f.pinHash ? 'เปลี่ยน PIN' : 'ตั้ง PIN'}</button>
          {f.pinHash && <button className="btn" onClick={async () => { if (await confirmDialog('ยกเลิกการใช้ PIN?')) set({ pinHash: undefined }) }}>ลบ PIN</button>}
        </div>
      </Section>}

      <Section title="ข้อมูล">
        <p className="text-sm text-slate-500">สำรองล่าสุด: {saved.lastBackupAt ? thDateTime(saved.lastBackupAt) : 'ยังไม่เคย'}</p>
        <button className="btn btn-primary w-full" disabled={busy} onClick={() => run(async () => {
          download(new Blob([await exportData()], { type: 'application/json' }), `pos-backup-${dayKey(Date.now())}.json`)
        }, 'ดาวน์โหลดไฟล์สำรองแล้ว')}>สำรองข้อมูล (Backup)</button>
        <label className="btn w-full cursor-pointer">กู้คืนจากไฟล์ (Restore)
          <input type="file" accept=".json,application/json" hidden onChange={async (e) => {
            const input = e.target, file = input.files?.[0]
            if (file && await confirmDialog('กู้คืนข้อมูล?', `ข้อมูลปัจจุบันทั้งหมดจะถูกแทนที่ด้วยไฟล์ ${file.name}`)) await work(async () => importData(await file.text()), 'กู้คืนข้อมูลแล้ว')
            input.value = ''
          }} />
        </label>
        <button className="btn w-full" disabled={busy} onClick={() => work(loadSample, 'โหลดข้อมูลตัวอย่างแล้ว')}>โหลดข้อมูลตัวอย่าง</button>
        <button className="btn btn-danger w-full" disabled={busy} onClick={async () => {
          if (await confirmDialog('ล้างข้อมูลทั้งหมด?', 'สินค้า บิล สต็อก และการตั้งค่าจะถูกลบ') &&
            await confirmDialog('ยืนยันอีกครั้ง', 'ลบแล้วกู้คืนไม่ได้ถ้าไม่มีไฟล์สำรอง')) await work(clearAll, 'ล้างข้อมูลแล้ว')
        }}>ล้างข้อมูลทั้งหมด</button>
      </Section>
    </div>
  )
}
