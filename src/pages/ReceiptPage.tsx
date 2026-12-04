import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { CircleCheck, Download, Printer, Share2 } from 'lucide-react'
import { toBlob } from 'html-to-image'
import Receipt from '../components/Receipt'
import { Empty, promptDialog, requirePin, run } from '../components/ui'
import { getSale, voidSale } from '../services/sales'
import { getSettings } from '../services/settings'
import { printElement } from '../lib/print'
import { download } from '../lib/files'
import { isStaff } from '../lib/role'
import { money } from '../lib/money'

export default function ReceiptPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const fresh = !!useLocation().state?.fresh
  const sale = useLiveQuery(async () => (await getSale(Number(id))) ?? null, [id])
  const settings = useLiveQuery(getSettings)
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const printed = useRef(false)

  useEffect(() => {
    if (!fresh || !sale || !settings?.autoPrint || printed.current) return
    printed.current = true
    setTimeout(() => ref.current && void printElement(ref.current, settings.paper), 300)
  }, [fresh, sale, settings])

  if (sale === undefined || !settings) return null
  if (!sale) return <Empty>ไม่พบใบเสร็จ</Empty>

  const image = async () => {
    await document.fonts.ready
    const blob = await toBlob(ref.current!, { pixelRatio: 3, backgroundColor: '#fff', style: { margin: '0' } })
    if (!blob) throw new Error('toBlob failed')
    return new File([blob], `${sale.receiptNo}.png`, { type: 'image/png' })
  }
  const act = async (fn: () => Promise<void>) => { setBusy(true); await run(fn); setBusy(false) }
  const share = () => act(async () => {
    const file = await image()
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: sale.receiptNo }) }
      catch (e) { if ((e as Error).name !== 'AbortError') download(file, file.name) }
    } else download(file, file.name)
  })
  const cancel = async () => {
    if (!(await requirePin('ใส่ PIN เพื่อยกเลิกบิล'))) return
    const reason = await promptDialog('ยกเลิกบิล', `เหตุผลที่ยกเลิก ${sale.receiptNo}`)
    if (reason !== null) await run(() => voidSale(sale.id!, reason), 'ยกเลิกบิลและคืนสต็อกแล้ว')
  }

  return (
    <div className="mx-auto max-w-3xl space-y-3 p-3">
      {fresh && (
        <div className="no-print rounded-2xl bg-emerald-600 p-4 text-center text-white" role="status">
          <div className="flex items-center justify-center gap-2 font-bold"><CircleCheck size={20} />ขายสำเร็จ {money(sale.total)} บาท</div>
          {sale.change > 0 && <><div className="mt-2 text-sm">เงินทอน</div><div className="text-6xl font-bold">{money(sale.change)}</div></>}
        </div>
      )}
      <div className="no-print grid grid-cols-3 gap-2">
        <button className="btn btn-primary" onClick={() => run(() => printElement(ref.current!, settings.paper))}><Printer size={18} />พิมพ์</button>
        <button className="btn" disabled={busy} onClick={() => act(async () => { const f = await image(); download(f, f.name) })}><Download size={18} />บันทึกรูป</button>
        <button className="btn" disabled={busy} onClick={share}><Share2 size={18} />แชร์</button>
        {fresh
          ? <button className="btn btn-green col-span-3 min-h-14 text-lg" autoFocus onClick={() => navigate('/')}>ขายรายการต่อไป</button>
          : <button className="btn col-span-3" onClick={() => navigate('/bills')}>← บิลย้อนหลัง</button>}
      </div>
      <div className="flex justify-center overflow-x-auto">
        <div className="h-fit shadow-lg"><Receipt ref={ref} sale={sale} settings={settings} copy={!fresh} /></div>
      </div>
      {sale.status === 'void'
        ? <p className="text-center text-red-600">ยกเลิกแล้ว: {sale.voidReason}</p>
        : !isStaff() && <div className="no-print text-center"><button className="btn text-red-600" onClick={cancel}>ยกเลิกบิลนี้</button></div>}
    </div>
  )
}
