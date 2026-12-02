import { db } from './db'
import type { Settings } from '../types'

export const defaultSettings: Settings = {
  shopName: 'ร้านของชำ', address: '', phone: '', taxId: '', footer: 'ขอบคุณที่อุดหนุน', paper: '58', prefix: 'R',
  promptpayId: '', qrOnReceipt: false, vatMode: 'none', allowNegative: false, sound: true, autoPrint: false, quickKeys: [],
}
export async function getSettings(): Promise<Settings> {
  const row = await db.settings.get('app')
  return { ...defaultSettings, ...(row?.value as Partial<Settings> | undefined) }
}
export function saveSettings(patch: Partial<Settings>) {
  return db.transaction('rw', db.settings, async () => {
    await db.settings.put({ key: 'app', value: { ...(await getSettings()), ...patch } })
  })
}
export async function hashPin(pin: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`grocery-pos:${pin}`))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
