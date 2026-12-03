// การติดต่อเครื่องกลาง: เรียกคำสั่ง + รับสัญญาณว่าข้อมูลเปลี่ยน
import { AppError } from './api/db'

const KEY = 'pos-lan-token'
let token = localStorage.getItem(KEY) ?? ''
let version = 0
let online = true
let events: EventSource | null = null
let onLogout = () => {}
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export const subscribe = (f: () => void) => { subs.add(f); return () => void subs.delete(f) }
export const getVersion = () => version
export const getOnline = () => online
export const setLogoutHandler = (f: () => void) => { onLogout = f }
const bump = () => { version++; inflight.clear(); emit() }
const setOnline = (v: boolean) => { if (online !== v) { online = v; emit() } }

export function setToken(t: string) {
  token = t
  if (t) localStorage.setItem(KEY, t)
  else localStorage.removeItem(KEY)
  events?.close()
  events = null
  inflight.clear()
  if (t) connect()
}

export function connect() {
  if (!token || events) return
  const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`)
  events = es
  es.onopen = () => { setOnline(true); bump() } // ต่อกลับมาแล้วดึงข้อมูลใหม่
  es.onmessage = bump
  es.addEventListener('logout', () => onLogout())
  es.onerror = () => {
    setOnline(false)
    if (es.readyState !== EventSource.CLOSED) return
    events = null
    setTimeout(async () => {
      try {
        const s = await request<{ me: unknown }>('/api/state')
        if (!s.me) onLogout()
        else connect()
      } catch { connect() }
    }, 3000)
  }
}

export async function request<T>(path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout?.(60_000),
    })
  } catch {
    setOnline(false)
    throw new AppError('ติดต่อเครื่องกลางไม่ได้ ตรวจ Wi-Fi และว่าเครื่องกลางเปิดอยู่')
  }
  setOnline(true)
  const data = await res.json().catch(() => null)
  if (res.status === 401 && token) onLogout()
  if (!res.ok) throw new AppError(data?.error ?? 'เครื่องกลางเกิดข้อผิดพลาด')
  return data as T
}

const inflight = new Map<string, Promise<unknown>>()
export async function rpc<T>(method: string, ...args: unknown[]): Promise<T> {
  const { result } = await request<{ result: T }>('/api/rpc', { method, args })
  return (result ?? undefined) as T
}
/** อ่านข้อมูล: รวมคำขอที่เหมือนกันซึ่งกำลังรออยู่ */
export function read<T>(method: string, ...args: unknown[]): Promise<T> {
  const key = JSON.stringify([method, args])
  let p = inflight.get(key) as Promise<T> | undefined
  if (!p) {
    p = rpc<T>(method, ...args)
    inflight.set(key, p)
    const done = () => { if (inflight.get(key) === p) inflight.delete(key) }
    p.then(done, done)
  }
  return p
}
/** แก้ข้อมูล: อัปเดตหน้าจอเครื่องนี้ทันที ไม่ต้องรอสัญญาณ */
export async function write<T>(method: string, ...args: unknown[]): Promise<T> {
  const result = await rpc<T>(method, ...args)
  bump()
  return result
}
// มือถือพักจอแล้วการเชื่อมต่ออาจค้าง: เปิดจอกลับมาให้ต่อใหม่และดึงข้อมูลล่าสุด
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !token) return
  events?.close()
  events = null
  connect()
})
if (token) connect()
