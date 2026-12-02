import { useEffect, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { defaultSettings, getSettings } from './services/settings'
import { listCategories, listProducts } from './services/products'

export const useSettings = () => useLiveQuery(getSettings) ?? defaultSettings
export const useProducts = () => useLiveQuery(listProducts)
export const useCategories = () => useLiveQuery(listCategories) ?? []

/** แปลงปุ่มเป็นตัวอักษรจากตำแหน่งปุ่มจริง เพื่อให้เครื่องสแกนใช้ได้แม้คีย์บอร์ดเป็นภาษาไทย */
function charOf(e: KeyboardEvent) {
  const d = /^(?:Digit|Numpad)(\d)$/.exec(e.code)
  if (d && !(e.shiftKey && e.code.startsWith('Digit'))) return d[1]
  const k = /^Key([A-Z])$/.exec(e.code)
  if (k) return e.shiftKey ? k[1] : k[1].toLowerCase()
  return e.key.length === 1 ? e.key : ''
}

/** เครื่องสแกน USB/Bluetooth: ตัวอักษรห่างกัน < 50ms และจบด้วย Enter */
export function useScanner(onScan: (code: string) => void, enabled = true) {
  const cb = useRef(onScan)
  cb.current = onScan
  useEffect(() => {
    if (!enabled) return
    let buf = '', last = 0
    let field: HTMLInputElement | null = null, before = ''
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const now = performance.now()
      if (now - last > 50) buf = ''
      if (e.key === 'Enter') {
        if (buf.length >= 3) {
          e.preventDefault()
          e.stopPropagation()
          if (field?.isConnected) { // คืนค่าช่องกรอกที่ถูกเครื่องสแกนพิมพ์ใส่
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, before)
            field.dispatchEvent(new Event('input', { bubbles: true }))
          }
          cb.current(buf)
        }
        buf = ''
        return
      }
      const c = charOf(e)
      if (!c) return
      if (!buf) {
        field = e.target instanceof HTMLInputElement ? e.target : null
        before = field?.value ?? ''
      }
      buf += c
      last = now
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [enabled])
}
