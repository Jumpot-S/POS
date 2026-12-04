import { db } from './db'
import { salesBetween } from './sales'
import { listMovements } from './stock'
import type { Sale } from '../types'
import { buckets, shiftRange, type Period, type Range } from '../lib/date'

export function summarize(sales: Sale[]) {
  const paid = sales.filter((s) => s.status === 'paid')
  const net = paid.reduce((a, s) => a + s.total, 0)
  const cost = paid.reduce((a, s) => a + s.items.reduce((b, i) => b + Math.round(i.unitCost * i.baseQty), 0), 0)
  const discount = paid.reduce((a, s) => a + s.discount + s.items.reduce((b, i) => b + i.discount, 0), 0)
  return {
    net, bills: paid.length, avg: paid.length ? Math.round(net / paid.length) : 0, cost, profit: net - cost,
    margin: net ? ((net - cost) / net) * 100 : 0, discount, voided: sales.length - paid.length,
  }
}

export async function salesReport(period: Period, range: Range, now = Date.now()) {
  // ช่วงที่ยังไม่จบ เทียบกับช่วงก่อนถึงเวลาเดียวกัน
  const partial = range.from <= now && now < range.to
  const prevRange = shiftRange(period, range, -1)
  const [sales, prevAll, products, categories, movements] = await Promise.all([
    salesBetween(range),
    salesBetween(prevRange),
    db.products.toArray(),
    db.categories.toArray(),
    listMovements({ range }),
  ])
  const prevSales = partial ? prevAll.filter((s) => s.createdAt < prevRange.from + (now - range.from)) : prevAll
  const paid = sales.filter((s) => s.status === 'paid')
  const series = buckets(period, range).map((b) => {
    const s = summarize(paid.filter((x) => x.createdAt >= b.from && x.createdAt < b.to))
    return { label: b.label, net: s.net, profit: s.profit, bills: s.bills }
  })

  const pay = { cash: 0, transfer: 0 }
  const items = new Map<string, { name: string; qty: number; unit: string; amount: number }>()
  const cats = new Map<string, number>()
  const byId = new Map(products.map((p) => [p.id!, p]))
  const catName = new Map(categories.map((c) => [c.id!, c.name]))
  const sold = new Set<number>()
  for (const s of paid) {
    for (const p of s.payments) pay[p.method] += p.amount
    const ratio = s.subtotal ? s.total / s.subtotal : 0 // เฉลี่ยส่วนลดท้ายบิลลงแต่ละรายการ
    for (const i of s.items) {
      const p = i.productId === null ? undefined : byId.get(i.productId)
      const key = i.productId === null ? `x:${i.name}` : String(i.productId)
      const row = items.get(key) ?? { name: p?.name ?? i.name, qty: 0, unit: p?.baseUnit ?? 'ชิ้น', amount: 0 }
      row.qty += i.baseQty
      row.amount += i.lineTotal * ratio
      items.set(key, row)
      const c = (p?.categoryId && catName.get(p.categoryId)) || 'ไม่ระบุหมวด'
      cats.set(c, (cats.get(c) ?? 0) + i.lineTotal * ratio)
      if (i.productId !== null) sold.add(i.productId)
    }
  }
  const list = [...items.values()].map((x) => ({ ...x, amount: Math.round(x.amount) }))
  const moveSum = (type: 'IN' | 'OUT') => {
    const m = movements.filter((x) => x.type === type)
    return { count: m.length, value: Math.round(m.reduce((a, x) => a + Math.abs(x.qty) * x.unitCost, 0)) }
  }
  const active = products.filter((p) => p.active)
  return {
    summary: summarize(sales),
    previous: summarize(prevSales),
    partial,
    series, pay,
    topQty: [...list].sort((a, b) => b.qty - a.qty).slice(0, 10),
    topAmount: [...list].sort((a, b) => b.amount - a.amount).slice(0, 10),
    categories: [...cats].map(([name, amount]) => ({ name, amount: Math.round(amount) })).sort((a, b) => b.amount - a.amount),
    deadStock: active.filter((p) => !sold.has(p.id!) && p.stock > 0),
    lowStock: active.filter((p) => p.stock <= p.minStock),
    stock: products,
    stockValue: Math.round(products.reduce((a, p) => a + Math.max(0, p.stock) * p.cost, 0)),
    received: moveSum('IN'),
    issued: moveSum('OUT'),
    sales,
  }
}
