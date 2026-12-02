// ประเทศไทย UTC+7 ไม่มี DST จึงคำนวณขอบเขตวันด้วย offset คงที่
const OFFSET = 7 * 3600_000
export const DAY = 86_400_000
const TZ = 'Asia/Bangkok'
const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('th-TH', { timeZone: TZ, ...o })
const dateF = f({ day: 'numeric', month: 'short', year: 'numeric' })
const timeF = f({ hour: '2-digit', minute: '2-digit', hour12: false })
const monthF = f({ month: 'long', year: 'numeric' })
const yearF = f({ year: 'numeric' })
export const thDate = (t: number) => dateF.format(t)
export const thDateTime = (t: number) => `${dateF.format(t)} ${timeF.format(t)}`

/** yyyy-mm-dd ตามเวลาไทย */
export const dayKey = (t: number) => new Date(t + OFFSET).toISOString().slice(0, 10)
export const fromDayKey = (k: string) => Date.parse(`${k}T00:00:00+07:00`)
export const startOfDay = (t: number) => fromDayKey(dayKey(t))
const parts = (t: number) => { const d = new Date(t + OFFSET); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), dow: d.getUTCDay(), h: d.getUTCHours() } }
const monthStart = (y: number, m: number) => Date.UTC(y, m, 1) - OFFSET

export type Period = 'day' | 'week' | 'month' | 'year' | 'custom'
export interface Range { from: number; to: number } // [from, to)

export function rangeOf(period: Exclude<Period, 'custom'>, anchor: number): Range {
  const s = startOfDay(anchor), p = parts(anchor)
  if (period === 'day') return { from: s, to: s + DAY }
  if (period === 'week') { const from = s - ((p.dow + 6) % 7) * DAY; return { from, to: from + 7 * DAY } }
  if (period === 'month') return { from: monthStart(p.y, p.m), to: monthStart(p.y, p.m + 1) }
  return { from: monthStart(p.y, 0), to: monthStart(p.y + 1, 0) }
}
export const shiftRange = (period: Period, r: Range, dir: -1 | 1): Range => {
  if (period === 'custom') { const len = r.to - r.from; return { from: r.from + dir * len, to: r.to + dir * len } }
  return rangeOf(period, dir < 0 ? r.from - 1 : r.to)
}
export function rangeLabel(period: Period, r: Range) {
  if (period === 'day') return thDate(r.from)
  if (period === 'month') return monthF.format(r.from)
  if (period === 'year') return yearF.format(r.from)
  return `${thDate(r.from)} – ${thDate(r.to - 1)}`
}

export interface Bucket extends Range { label: string }
export function buckets(period: Period, r: Range): Bucket[] {
  const days = Math.round((r.to - r.from) / DAY)
  const out: Bucket[] = []
  if (days <= 1) {
    for (let h = 0; h < 24; h++) out.push({ from: r.from + h * 3600_000, to: r.from + (h + 1) * 3600_000, label: `${h}น.` })
  } else if (period !== 'year' && days <= 62) {
    for (let t = r.from; t < r.to; t += DAY) out.push({ from: t, to: t + DAY, label: f({ day: 'numeric', month: 'numeric' }).format(t) })
  } else {
    let t = r.from
    while (t < r.to) {
      const p = parts(t), next = monthStart(p.y, p.m + 1)
      out.push({ from: t, to: Math.min(next, r.to), label: f({ month: 'short' }).format(t) })
      t = next
    }
  }
  return out
}
