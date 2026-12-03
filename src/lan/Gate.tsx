// ล็อกอินก่อนใช้งาน (โหมด LAN)
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { connect, getOnline, request, setLogoutHandler, setToken, subscribe } from './client'
import { Field, Overlays, run } from '../components/ui'
import { session } from '../lib/role'
import { clearCart } from '../lib/cart'

interface User { id: number; name: string; role: 'owner' | 'staff' }
interface State { needsSetup: boolean; canSetup: boolean; users: { id: number; name: string }[]; me: User | null }

export default function Gate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>()
  const [failed, setFailed] = useState(false)
  const online = useSyncExternalStore(subscribe, getOnline)

  const load = useCallback(async () => {
    try {
      const s = await request<State>('/api/state')
      session.role = s.me?.role ?? null
      session.name = s.me?.name ?? ''
      if (s.me) connect()
      else setToken('')
      setState(s)
      setFailed(false)
    } catch { setFailed(true) }
  }, [])

  useEffect(() => {
    setLogoutHandler(() => { setToken(''); void load() })
    session.logout = async () => {
      await request('/api/logout', {}).catch(() => {})
      clearCart()
      setToken('')
      location.hash = '#/'
      await load()
    }
    void load()
  }, [load])

  if (!state) {
    return (
      <div className="space-y-3 p-8 text-center">
        <p>{failed ? 'ติดต่อเครื่องกลางไม่ได้ ตรวจ Wi-Fi และว่าเครื่องกลางเปิดอยู่' : 'กำลังเชื่อมต่อ…'}</p>
        {failed && <button className="btn btn-primary" onClick={load}>ลองใหม่</button>}
      </div>
    )
  }
  if (!state.me) return <><Login state={state} done={load} /><Overlays /></>
  return (
    <>
      {!online && <div className="no-print fixed inset-x-0 top-0 z-[55] bg-red-600 p-2 text-center font-bold text-white">ติดต่อเครื่องกลางไม่ได้ ยังขายไม่ได้จนกว่าจะเชื่อมต่อ</div>}
      <div key={state.me.id}>{children}</div>
    </>
  )
}

function Login({ state, done }: { state: State; done: () => Promise<void> }) {
  const [userId, setUserId] = useState(0)
  const [name, setName] = useState('')
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const selected = userId || state.users[0]?.id

  if (state.needsSetup && !state.canSetup) {
    return <p className="p-8 text-center">ยังไม่ได้ตั้งเจ้าของร้าน กรุณาเปิด <b>https://localhost:{location.port}</b> บนเครื่องกลางก่อน</p>
  }
  const submit = () => run(async () => {
    if (state.needsSetup && pin !== again) throw new (await import('./api/db')).AppError('PIN ไม่ตรงกัน')
    const r = await request<{ token: string }>(state.needsSetup ? '/api/setup' : '/api/login', state.needsSetup ? { name, pin } : { userId: selected, pin })
    setToken(r.token)
    await done()
  }).then((ok) => { if (!ok) setPin('') })

  const pinInput = (value: string, set: (v: string) => void, label: string) => (
    <Field label={label}><input className="input text-center text-2xl" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={value} onChange={(e) => set(e.target.value.replace(/\D/g, ''))} /></Field>
  )
  return (
    <form className="mx-auto max-w-sm space-y-3 p-6" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <h1 className="text-center text-2xl font-bold">{state.needsSetup ? 'สร้างบัญชีเจ้าของร้าน' : 'เข้าสู่ระบบ'}</h1>
      {state.needsSetup ? (
        <Field label="ชื่อ"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {state.users.map((u) => <button key={u.id} type="button" className={`btn min-h-14 ${selected === u.id ? 'btn-on' : ''}`} onClick={() => setUserId(u.id)}>{u.name}</button>)}
        </div>
      )}
      {pinInput(pin, setPin, 'PIN (ตัวเลข 4–6 หลัก)')}
      {state.needsSetup && pinInput(again, setAgain, 'ยืนยัน PIN')}
      <button className="btn btn-primary min-h-14 w-full text-lg" disabled={pin.length < 4}>{state.needsSetup ? 'สร้างบัญชี' : 'เข้าสู่ระบบ'}</button>
    </form>
  )
}
