import { useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { salesReport } from '../services/reports'
import { requirePin, run } from '../components/ui'
import { useSettings } from '../hooks'
import { DAY, dayKey, fromDayKey, rangeLabel, rangeOf, shiftRange, thDateTime, type Period, type Range } from '../lib/date'
import { money, qtyText } from '../lib/money'
import { stockText } from '../lib/units'
import { downloadCsv, downloadXlsx } from '../lib/files'

const periods: [Period, string][] = [['day', 'วัน'], ['week', 'สัปดาห์'], ['month', 'เดือน'], ['year', 'ปี'], ['custom', 'กำหนดเอง']]

const Table = ({ title, head, rows }: { title: string; head: string[]; rows: ReactNode[][] }) => (
  <section className="card min-w-0 break-inside-avoid overflow-x-auto">
    <h2 className="mb-1 font-bold">{title}</h2>
    {rows.length ? (
      <table className="w-full text-sm">
        <thead><tr>{head.map((h, i) => <th key={h} className={`border-b py-1 ${i ? 'pl-2 text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, n) => <tr key={n} className="border-b border-slate-100">{r.map((c, i) => <td key={i} className={`py-1 ${i ? 'pl-2 text-right' : ''}`}>{c}</td>)}</tr>)}</tbody>
      </table>
    ) : <p className="text-sm text-slate-500">ไม่มีข้อมูล</p>}
  </section>
)

export default function Reports() {
  const [period, setPeriod] = useState<Period>('day')
  const [range, setRange] = useState<Range>(() => rangeOf('day', Date.now()))
  const [unlocked, setUnlocked] = useState(false)
  const [topBy, setTopBy] = useState<'qty' | 'amount'>('qty')
  const { pinHash } = useSettings()
  const owner = unlocked || !pinHash
  const data = useLiveQuery(() => salesReport(period, range), [period, range.from, range.to])
  const root = useRef<HTMLDivElement>(null)

  const choose = (p: Period) => { setPeriod(p); if (p !== 'custom') setRange(rangeOf(p, Date.now())) }
  const label = rangeLabel(period, range)

  const sheets = () => {
    const d = data!
    const s = d.summary
    const summary: (string | number)[][] = [['ช่วง', label], ['ยอดขายสุทธิ', s.net / 100], ['จำนวนบิล', s.bills], ['เฉลี่ยต่อบิล', s.avg / 100], ['ส่วนลดรวม', s.discount / 100], ['บิลยกเลิก', s.voided], ['เงินสด', d.pay.cash / 100], ['โอน', d.pay.transfer / 100]]
    if (owner) summary.push(['ต้นทุนขาย', s.cost / 100], ['กำไรขั้นต้น', s.profit / 100])
    return [
      { name: 'สรุป', rows: summary },
      { name: 'บิล', rows: [['เลขที่', 'วันเวลา', 'สถานะ', 'ส่วนลด', 'ยอดสุทธิ'], ...d.sales.map((x) => [x.receiptNo, thDateTime(x.createdAt), x.status === 'paid' ? 'ปกติ' : 'ยกเลิก', x.discount / 100, x.total / 100])] },
      { name: 'ขายดี', rows: [['สินค้า', 'จำนวน', 'หน่วย', 'ยอดเงิน'], ...d.topAmount.map((x) => [x.name, x.qty, x.unit, x.amount / 100])] },
      { name: 'สต็อก', rows: [['สินค้า', 'คงเหลือ', 'หน่วย', ...(owner ? ['ทุนต่อหน่วย', 'มูลค่าตามทุน'] : [])], ...d.stock.map((p) => [p.name, p.stock, p.baseUnit, ...(owner ? [p.cost / 100, Math.round(Math.max(0, p.stock) * p.cost) / 100] : [])])] },
    ]
  }

  const kpi = (title: string, now: number, prev: number, fmt: (n: number) => string = money, extra = '') => {
    const waiting = data?.partial && !now
    const pct = prev && !waiting ? ((now - prev) / Math.abs(prev)) * 100 : null
    return (
      <div className="card">
        <div className="text-sm text-slate-500">{title}</div>
        <div className="text-2xl font-bold">{fmt(now)}</div>
        <div className={`text-xs ${pct === null ? 'text-slate-500' : pct >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
          {waiting ? 'ยังไม่มียอดในช่วงนี้' : pct === null ? (data?.partial ? 'ช่วงก่อน ณ เวลานี้ยังไม่มียอด' : 'ไม่มีข้อมูลช่วงก่อน') : `${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct).toFixed(1)}% จาก${data?.partial ? 'เวลาเดียวกันของ' : ''}ช่วงก่อน`}{extra && <span className="text-slate-600"> · {extra}</span>}
        </div>
      </div>
    )
  }

  return (
    <div ref={root} className="mx-auto max-w-5xl space-y-3 p-3">
      <div className="no-print grid grid-cols-5 gap-1">
        {periods.map(([p, t]) => <button key={p} className={`btn !px-1 text-sm ${period === p ? 'btn-on' : ''}`} onClick={() => choose(p)}>{t}</button>)}
      </div>
      <div className="flex items-center gap-2">
        <button className="btn no-print" aria-label="ช่วงก่อนหน้า" onClick={() => setRange(shiftRange(period, range, -1))}>◀</button>
        <b className="flex-1 text-center">{label}</b>
        <button className="btn no-print" aria-label="ช่วงถัดไป" onClick={() => setRange(shiftRange(period, range, 1))}>▶</button>
      </div>
      {period === 'custom' && (
        <div className="no-print grid grid-cols-2 gap-2">
          <input type="date" className="input" value={dayKey(range.from)} onChange={(e) => { if (!e.target.value) return; const from = fromDayKey(e.target.value); setRange({ from, to: Math.max(range.to, from + DAY) }) }} />
          <input type="date" className="input" value={dayKey(range.to - 1)} onChange={(e) => { if (!e.target.value) return; const to = fromDayKey(e.target.value) + DAY; setRange({ from: Math.min(range.from, to - DAY), to }) }} />
        </div>
      )}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {kpi('ยอดขายสุทธิ', data.summary.net, data.previous.net)}
            {kpi('จำนวนบิล', data.summary.bills, data.previous.bills, String)}
            {kpi('เฉลี่ยต่อบิล', data.summary.avg, data.previous.avg)}
            {kpi('ส่วนลดรวม', data.summary.discount, data.previous.discount)}
            {owner && kpi('ต้นทุนขาย', data.summary.cost, data.previous.cost)}
            {owner && kpi('กำไรขั้นต้น', data.summary.profit, data.previous.profit, money, `${data.summary.margin.toFixed(1)}%`)}
            {kpi('บิลยกเลิก', data.summary.voided, data.previous.voided, String)}
            {!owner && <button className="btn no-print h-full" onClick={async () => setUnlocked(await requirePin())}>🔒 ดูต้นทุน/กำไร</button>}
          </div>
          <section className="card">
            <h2 className="mb-2 font-bold">ยอดขาย (บาท)</h2>
            {!data.summary.bills ? <p className="py-8 text-center text-slate-500">ยังไม่มียอดขายในช่วงนี้</p> : <div className="h-60">
              <ResponsiveContainer>
                <BarChart data={data.series.map((x) => ({ label: x.label, ยอดขาย: x.net / 100 }))}>
                  <CartesianGrid vertical={false} stroke="var(--color-slate-200)" />
                  <XAxis dataKey="label" fontSize={11} />
                  <YAxis width={48} fontSize={11} />
                  <Tooltip contentStyle={{ background: 'var(--color-card)', borderColor: 'var(--color-slate-200)' }} cursor={{ fill: 'var(--color-slate-100)' }} formatter={(v: number) => money(Math.round(v * 100))} />
                  <Bar dataKey="ยอดขาย" fill="#1d4ed8" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>}
          </section>
          <div className="grid gap-3 md:grid-cols-2">
            <Table title="แยกตามวิธีชำระ" head={['วิธี', 'ยอดเงิน']} rows={[['เงินสด', money(data.pay.cash)], ['โอน/พร้อมเพย์', money(data.pay.transfer)]]} />
            <Table title="ยอดตามหมวดหมู่" head={['หมวด', 'ยอดเงิน']} rows={data.categories.map((c) => [c.name, money(c.amount)])} />
            <div className="min-w-0 space-y-1">
              <div className="no-print flex gap-2">
                <button className={`btn ${topBy === 'qty' ? 'btn-on' : ''}`} onClick={() => setTopBy('qty')}>ตามจำนวน</button>
                <button className={`btn ${topBy === 'amount' ? 'btn-on' : ''}`} onClick={() => setTopBy('amount')}>ตามยอดเงิน</button>
              </div>
              <Table title="10 อันดับขายดี" head={['สินค้า', 'จำนวน', 'ยอดเงิน']} rows={(topBy === 'qty' ? data.topQty : data.topAmount).map((x) => [x.name, `${qtyText(x.qty)} ${x.unit}`, money(x.amount)])} />
            </div>
            <Table title="สินค้าใกล้หมด" head={['สินค้า', 'คงเหลือ']} rows={data.lowStock.map((p) => [p.name, stockText(p)])} />
            <Table title="สินค้าไม่เคลื่อนไหวในช่วงนี้" head={['สินค้า', 'คงเหลือ']} rows={data.deadStock.map((p) => [p.name, stockText(p)])} />
            <Table title="สรุปรับเข้า / เบิกออก" head={['ประเภท', 'รายการ', ...(owner ? ['มูลค่าทุน'] : [])]} rows={[['รับเข้า', data.received.count, ...(owner ? [money(data.received.value)] : [])], ['เบิกออก', data.issued.count, ...(owner ? [money(data.issued.value)] : [])]]} />
          </div>
          <Table title={`สต็อกคงเหลือ${owner ? ` · มูลค่าตามทุนรวม ${money(data.stockValue)}` : ''}`} head={['สินค้า', 'คงเหลือ', ...(owner ? ['มูลค่า'] : [])]}
            rows={data.stock.map((p) => [p.name, stockText(p), ...(owner ? [money(Math.round(Math.max(0, p.stock) * p.cost))] : [])])} />
          <div className="no-print grid grid-cols-3 gap-2">
            <button className="btn" onClick={() => run(() => downloadXlsx(sheets(), `report-${dayKey(range.from)}.xlsx`))}>Excel</button>
            <button className="btn" onClick={() => run(() => {
              const s = sheets()
              downloadCsv([...s[0].rows, [], ...s[1].rows], `report-${dayKey(range.from)}.csv`)
            })}>CSV</button>
            <button className="btn" onClick={() => window.print()}>พิมพ์รายงาน</button>
          </div>
        </>
      )}
    </div>
  )
}
