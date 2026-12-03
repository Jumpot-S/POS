import { read, write } from '../client'
import { defaultSettings } from '../../lib/defaults'
import type { Settings } from '../../types'

export { defaultSettings }
export const getSettings = () => read<Settings>('settings.getSettings')
// ส่งทีละคำขอ: พิมพ์เร็วแล้วคำขอเก่าต้องไม่มาถึงทีหลัง
let last: Promise<unknown> = Promise.resolve()
export function saveSettings(patch: Partial<Settings>) {
  const next = last.then(() => write<void>('settings.saveSettings', patch))
  last = next.catch(() => {})
  return next
}
export const hashPin = async (_pin: string) => '' // โหมด LAN ใช้บัญชีผู้ใช้บนเครื่องกลาง
