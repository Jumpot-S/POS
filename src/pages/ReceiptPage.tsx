import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { toBlob } from 'html-to-image'
import Receipt from '../components/Receipt'
import { Empty, promptDialog, requirePin, run } from '../components/ui'
import { getSale, voidSale } from '../services/sales'
import { getSettings } from '../services/settings'
import { printElement } from '../lib/print'
import { download } from '../lib/files'
import { isStaff } from '../lib/role'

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
      <div className="no-print grid grid-cols-3 gap-2">
        <button className="btn btn-primary" onClick={() => run(() => printElement(ref.current!, settings.paper))}>🖨️ พิมพ์</button>
        <button className="btn" disabled={busy} onClick={() => act(async () => { const f = await image(); download(f, f.name) })}>💾 บันทึกรูป</button>
        <button className="btn" disabled={busy} onClick={share}>📤 แชร์</button>
        {fresh
          ? <button className="btn btn-green col-span-3 min-h-14 text-lg" autoFocus onClick={() => navigate('/')}>ขายรายการต่อไป</button>
          : <button className="btn col-span-3" onClick={() => navigate('/bills')}>← บิลย้อนหลัง</button>}
      </div>
      {fresh && sale.change > 0 && <p className="text-center text-3xl font-bold text-emerald-700">เงินทอน {(sale.change / 100).toFixed(2)}</p>}
      <div className="flex justify-center overflow-x-auto">
        <div className="h-fit shadow-lg"><Receipt ref={ref} sale={sale} settings={settings} copy={!fresh} /></div>
      </div>
      {sale.status === 'void'
        ? <p className="text-center text-red-600">ยกเลิกแล้ว: {sale.voidReason}</p>
        : !isStaff() && <div className="no-print text-center"><button className="btn text-red-600" onClick={cancel}>ยกเลิกบิลนี้</button></div>}
    </div>
  )
}
