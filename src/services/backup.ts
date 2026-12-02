import { db, AppError } from './db'
import { saveSettings } from './settings'

const tables = () => [db.products, db.categories, db.sales, db.stockMovements, db.stockReceipts, db.heldBills, db.settings, db.counters]

export async function exportData(): Promise<string> {
  await saveSettings({ lastBackupAt: Date.now() })
  const data: Record<string, unknown[]> = {}
  await db.transaction('r', tables(), async () => {
    for (const t of tables()) data[t.name] = await t.toArray()
  })
  return JSON.stringify({ app: 'grocery-pos', version: 1, exportedAt: new Date().toISOString(), data })
}

export async function importData(json: string) {
  let parsed: { app?: string; data?: Record<string, unknown[]> }
  try { parsed = JSON.parse(json) } catch { throw new AppError('ไฟล์เสียหรือไม่ใช่ไฟล์สำรองข้อมูล') }
  const data = parsed?.data
  if (parsed?.app !== 'grocery-pos' || !data || tables().some((t) => !Array.isArray(data[t.name]))) {
    throw new AppError('ไฟล์นี้ไม่ใช่ไฟล์สำรองข้อมูลของระบบ POS')
  }
  await db.transaction('rw', tables(), async () => {
    for (const t of tables()) {
      await t.clear()
      await (t as { bulkAdd(rows: unknown[]): Promise<unknown> }).bulkAdd(data[t.name])
    }
  })
}

export function clearAll() {
  return db.transaction('rw', tables(), async () => {
    for (const t of tables()) await t.clear()
  })
}

export async function needsBackup(lastBackupAt?: number) {
  const first = await db.sales.orderBy('createdAt').first()
  if (!first) return false
  return Date.now() - (lastBackupAt ?? first.createdAt) > 7 * 86_400_000
}
