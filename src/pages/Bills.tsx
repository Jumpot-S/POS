import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Empty } from '../components/ui'
import { searchSales } from '../services/sales'
import { DAY, fromDayKey, thDateTime } from '../lib/date'
import { money } from '../lib/money'

export default function Bills() {
  const [q, setQ] = useState('')
  const [date, setDate] = useState('')
  const rows = useLiveQuery(() => searchSales(q, date ? { from: fromDayKey(date), to: fromDayKey(date) + DAY } : undefined), [q, date])
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-3">
      <h1 className="text-xl font-bold">บิลย้อนหลัง</h1>
      <div className="grid grid-cols-2 gap-2">
        <input className="input" type="search" placeholder="เลขที่ใบเสร็จ" value={q} onChange={(e) => setQ(e.target.value)} />
        <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      {rows?.length === 0 && <Empty>ไม่พบบิล</Empty>}
      <ul className="card divide-y !p-0">
        {rows?.map((s) => (
          <li key={s.id}>
            <Link to={`/receipt/${s.id}`} className="flex min-h-11 justify-between gap-2 p-2 hover:bg-blue-50">
              <span><b>{s.receiptNo}</b>{s.status === 'void' && <span className="ml-2 font-bold text-red-600">ยกเลิก</span>}<span className="block text-sm text-slate-500">{thDateTime(s.createdAt)} · {s.items.length} รายการ{s.cashier && ` · ${s.cashier}`}</span></span>
              <b className={s.status === 'void' ? 'text-slate-400 line-through' : ''}>{money(s.total)}</b>
            </Link>
          </li>
        ))}
      </ul>
      {rows?.length === 200 && <p className="text-center text-sm text-slate-500">แสดง 200 บิลล่าสุด ค้นหาด้วยวันที่เพื่อดูบิลเก่า</p>}
    </div>
  )
}
