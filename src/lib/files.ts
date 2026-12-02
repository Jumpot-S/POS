export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
type Row = (string | number)[]
export function downloadCsv(rows: Row[], name: string) {
  const esc = (v: string | number) => {
    let s = String(v)
    if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}` // กันสูตรใน Excel
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  download(new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), name)
}
export async function downloadXlsx(sheets: { name: string; rows: Row[] }[], name: string) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  for (const s of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.rows), s.name)
  const data = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  download(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name)
}
/** ย่อรูปให้ data URL ไม่เกิน ~100KB */
export async function shrinkImage(file: File, max = 100_000): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    let size = 600, q = 0.85, out = ''
    for (let i = 0; i < 10; i++) {
      const k = Math.min(1, size / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.width * k))
      c.height = Math.max(1, Math.round(img.height * k))
      const g = c.getContext('2d')!
      g.fillStyle = '#fff'
      g.fillRect(0, 0, c.width, c.height)
      g.drawImage(img, 0, 0, c.width, c.height)
      out = c.toDataURL('image/jpeg', q)
      if (out.length * 0.75 <= max) break
      size *= 0.8
      q = Math.max(0.5, q - 0.07)
    }
    return out
  } finally {
    URL.revokeObjectURL(url)
  }
}
