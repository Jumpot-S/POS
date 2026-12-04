import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import QRCode from 'qrcode'
import generatePayload from 'promptpay-qr'
import { Modal, MoneyInput, showError } from './ui'
import { createSale } from '../services/sales'
import { clearCart, useCart } from '../lib/cart'
import { totals } from '../lib/calc'
import { money } from '../lib/money'
import { cashOptions } from '../lib/smart'
import { useSettings } from '../hooks'
import type { Payment } from '../types'

type Mode = 'cash' | 'transfer' | 'mixed'

export default function Checkout({ onClose }: { onClose: () => void }) {
  const cart = useCart()
  const settings = useSettings()
  const navigate = useNavigate()
  const { total } = totals(cart, settings.vatMode)
  const [mode, setMode] = useState<Mode>('cash')
  const [received, setReceived] = useState<number>()
  const [cashPart, setCashPart] = useState<number>()
  const [qr, setQr] = useState('')
  const [busy, setBusy] = useState(false)

  const cashDue = mode === 'cash' ? total : mode === 'transfer' ? 0 : Math.min(total, cashPart ?? 0)
  const transferDue = total - cashDue
  const cash = mode === 'transfer' ? 0 : mode === 'mixed' ? cashDue : (received ?? total)
  const change = cash - cashDue
  const ok = change >= 0 && (mode !== 'mixed' || (cashDue > 0 && transferDue > 0))

  useEffect(() => {
    setQr('')
    if (!settings.promptpayId || transferDue <= 0) return
    let live = true
    QRCode.toDataURL(generatePayload(settings.promptpayId.replace(/\D/g, ''), { amount: transferDue / 100 }), { width: 240, margin: 1 })
      .then((u) => live && setQr(u)).catch(showError)
    return () => { live = false }
  }, [settings.promptpayId, transferDue])

  const confirm = async () => {
    if (!ok || busy) return
    setBusy(true)
    try {
      const payments: Payment[] = [{ method: 'cash', amount: cashDue }, { method: 'transfer', amount: transferDue }]
      const sale = await createSale(cart, payments, cash)
      clearCart()
      navigate(`/receipt/${sale.id}`, { state: { fresh: true } })
    } catch (e) { showError(e); setBusy(false) }
  }

  return (
    <Modal title="ชำระเงิน" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void confirm() }} className="space-y-3">
        <div className="rounded-xl bg-blue-50 p-3 text-center">
          <div className="text-sm">ยอดสุทธิ</div>
          <div className="text-5xl font-bold text-blue-800">{money(total)}</div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {([['cash', 'เงินสด'], ['transfer', 'โอน/พร้อมเพย์'], ['mixed', 'ผสม']] as const).map(([m, label]) => (
            <button key={m} type="button" className={`btn ${mode === m ? 'btn-on' : ''}`} onClick={() => setMode(m)}>{label}</button>
          ))}
        </div>
        {mode === 'cash' && (
          <>
            <label className="block"><span className="label">รับเงิน</span><MoneyInput value={received} placeholder={money(total)} onValue={setReceived} autoFocus={matchMedia('(pointer: fine)').matches} className="!text-2xl font-bold" /></label>
            <div className="grid grid-cols-3 gap-2">
              <button type="button" className="btn" onClick={() => setReceived(total)}>พอดี</button>
              {cashOptions(total).map((v) => <button key={v} type="button" className={`btn text-lg ${received === v ? 'btn-on' : ''}`} onClick={() => setReceived(v)}>{(v / 100).toLocaleString('en-US')}</button>)}
            </div>
          </>
        )}
        {mode === 'mixed' && <label className="block"><span className="label">ส่วนที่จ่ายเงินสด (บาท)</span><MoneyInput value={cashPart} onValue={setCashPart} className="!text-2xl font-bold" /></label>}
        {transferDue > 0 && (
          <div className="text-center">
            <div className="font-bold">ยอดโอน {money(transferDue)} บาท</div>
            {qr ? <img src={qr} alt="QR พร้อมเพย์" className="mx-auto" /> : !settings.promptpayId && <p className="text-sm text-slate-500">ตั้งเลขพร้อมเพย์ในหน้าตั้งค่าเพื่อแสดง QR</p>}
            <p className="text-sm text-slate-500">ตรวจสอบยอดเงินเข้าก่อนกดยืนยัน</p>
          </div>
        )}
        {mode === 'cash' && (
          <div className="flex items-baseline justify-between">
            <span className="font-bold">เงินทอน</span>
            <span className={`text-4xl font-bold ${change < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{change < 0 ? `ขาด ${money(-change)}` : money(change)}</span>
          </div>
        )}
        <button className="btn btn-green min-h-14 w-full text-xl" disabled={!ok || busy}>ยืนยันการขาย</button>
      </form>
    </Modal>
  )
}
