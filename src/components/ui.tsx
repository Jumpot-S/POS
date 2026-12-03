import { Component, useEffect, useRef, useState, useSyncExternalStore, type InputHTMLAttributes, type ReactNode } from 'react'
import { AppError } from '../services/db'
import { session } from '../lib/role'
import { getSettings, hashPin } from '../services/settings'

/* ---------- store เล็กๆ ---------- */
function store<T>(initial: T) {
  let v = initial
  const subs = new Set<() => void>()
  return {
    get: () => v,
    set: (n: T) => { v = n; subs.forEach((f) => f()) },
    use: () => useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f) }, () => v),
  }
}

/* ---------- Toast ---------- */
const toasts = store<{ id: number; text: string; ok: boolean }[]>([])
let seq = 0
export function toast(text: string, ok = true) {
  const id = ++seq
  toasts.set([...toasts.get().slice(-2), { id, text, ok }])
  setTimeout(() => toasts.set(toasts.get().filter((t) => t.id !== id)), ok ? 2200 : 4500)
}
export function showError(e: unknown) {
  if (!(e instanceof AppError)) console.error(e)
  toast(e instanceof AppError ? e.message : 'เกิดข้อผิดพลาด กรุณาลองใหม่', false)
}
/** เรียกงาน async แล้วแสดง error เป็นภาษาไทย */
export async function run(fn: () => unknown, success?: string) {
  try {
    await fn()
    if (success) toast(success)
    return true
  } catch (e) {
    showError(e)
    return false
  }
}

/* ---------- Modal ---------- */
const stack: number[] = []
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const id = ++seq
    stack.push(id)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && stack.at(-1) === id) close.current() }
    window.addEventListener('keydown', onKey)
    return () => { stack.splice(stack.indexOf(id), 1); window.removeEventListener('keydown', onKey) }
  }, [])
  return (
    <div className="no-print fixed inset-0 z-40 flex items-end justify-center bg-black/50 md:items-center md:p-4">
      <div role="dialog" aria-label={title} className={`flex max-h-[94dvh] w-full flex-col rounded-t-2xl bg-white md:rounded-2xl ${wide ? 'md:max-w-3xl' : 'md:max-w-md'}`}>
        <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" className="btn" onClick={onClose} aria-label="ปิด">✕</button>
        </div>
        <div className="overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  )
}

/* ---------- ยืนยัน / กรอกข้อความ / PIN ---------- */
type Ask = { title: string; message?: string; input?: 'text' | 'pin'; danger?: boolean; resolve: (v: string | null) => void }
const asks = store<Ask | null>(null)
const ask = (a: Omit<Ask, 'resolve'>) => new Promise<string | null>((resolve) => asks.set({ ...a, resolve }))
export const confirmDialog = async (title: string, message?: string, danger = true) => (await ask({ title, message, danger })) !== null
export const promptDialog = (title: string, message?: string) => ask({ title, message, input: 'text' })

/** คืน true ถ้าไม่ได้ตั้ง PIN หรือกรอกถูก */
export async function requirePin(why = 'ใส่ PIN เจ้าของร้าน') {
  if (session.role) {
    if (session.role === 'owner') return true
    toast('เฉพาะเจ้าของร้าน', false)
    return false
  }
  const { pinHash } = await getSettings()
  if (!pinHash) return true
  const pin = await ask({ title: why, input: 'pin' })
  if (pin === null) return false
  if ((await hashPin(pin)) === pinHash) return true
  toast('PIN ไม่ถูกต้อง', false)
  return false
}

function AskDialog({ a }: { a: Ask }) {
  const [v, setV] = useState('')
  const done = (r: string | null) => { asks.set(null); a.resolve(r) }
  return (
    <Modal title={a.title} onClose={() => done(null)}>
      <form onSubmit={(e) => { e.preventDefault(); done(v) }} className="space-y-3">
        {a.message && <p className="whitespace-pre-line">{a.message}</p>}
        {a.input && (
          <input className="input" autoFocus value={v} onChange={(e) => setV(e.target.value)}
            type={a.input === 'pin' ? 'password' : 'text'} inputMode={a.input === 'pin' ? 'numeric' : 'text'} autoComplete="off" />
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn" onClick={() => done(null)}>ไม่ใช่ตอนนี้</button>
          <button className={`btn ${a.danger ? 'btn-danger' : 'btn-primary'}`}>ยืนยัน</button>
        </div>
      </form>
    </Modal>
  )
}

export function Overlays() {
  const list = toasts.use()
  const a = asks.use()
  return (
    <>
      {a && <div className="relative z-50"><AskDialog a={a} /></div>}
      <div className="no-print pointer-events-none fixed inset-x-0 top-2 z-[60] flex flex-col items-center gap-1 px-3" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`rounded-lg px-4 py-2 font-bold text-white shadow-lg ${t.ok ? 'bg-slate-800' : 'bg-red-600'}`}>{t.text}</div>
        ))}
      </div>
    </>
  )
}

/* ---------- ช่องตัวเลข ---------- */
type NumProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: number | undefined; onValue: (n: number | undefined) => void; limit?: number }
export function NumberInput({ value, onValue, className = '', limit, ...rest }: NumProps) {
  const [text, setText] = useState(value === undefined ? '' : String(value))
  useEffect(() => {
    const cur = text === '' ? undefined : Number(text)
    if (cur !== value) setText(value === undefined ? '' : String(value))
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input {...rest} className={`input ${className}`} inputMode="decimal" value={text} onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const t = e.target.value.replace(/,/g, '')
        if (!/^\d*\.?\d*$/.test(t)) return
        let n = t === '' || t === '.' ? undefined : Number(t)
        const over = limit !== undefined && n !== undefined && n > limit
        if (over) { n = limit; toast(`ใส่ได้สูงสุด ${limit}`, false) }
        setText(over ? String(limit) : t)
        onValue(n)
      }} />
  )
}
/** กรอกเป็นบาท เก็บเป็นสตางค์ */
export function MoneyInput({ value, onValue, ...rest }: NumProps) {
  return <NumberInput {...rest} value={value === undefined ? undefined : value / 100} onValue={(n) => onValue(n === undefined ? undefined : Math.round(n * 100))} />
}

export const Empty = ({ children }: { children: ReactNode }) => <div className="p-8 text-center text-slate-500">{children}</div>
export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block"><span className="label">{label}</span>{children}</label>
)

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="space-y-3 p-6 text-center">
        <p className="text-lg font-bold">เกิดข้อผิดพลาดในการแสดงหน้าจอ</p>
        <p>ข้อมูลของร้านยังอยู่ครบ กรุณาโหลดใหม่</p>
        <button className="btn btn-primary" onClick={() => { location.hash = '#/'; location.reload() }}>โหลดใหม่</button>
      </div>
    )
  }
}
