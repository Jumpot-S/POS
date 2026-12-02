const fmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const money = (satang: number) => fmt.format(satang / 100)
export const toSatang = (v: string | number) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''))
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}
export const round3 = (n: number) => Math.round(n * 1000) / 1000
export const qtyText = (n: number) => round3(n).toLocaleString('en-US', { maximumFractionDigits: 3 })
