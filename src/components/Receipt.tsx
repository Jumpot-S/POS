import { forwardRef, useEffect, useState } from 'react'
import QRCode from 'qrcode'
import generatePayload from 'promptpay-qr'
import type { Sale, Settings } from '../types'
import { money, qtyText } from '../lib/money'
import { thDateTime } from '../lib/date'

const Row = ({ a, b, bold }: { a: string; b: string; bold?: boolean }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontWeight: bold ? 700 : 400 }}>
    <span style={{ minWidth: 0 }}>{a}</span><span style={{ whiteSpace: 'nowrap' }}>{b}</span>
  </div>
)
const Hr = () => <div style={{ borderTop: '1px dashed #000', margin: '4px 0' }} />
const width = { '58': '48mm', '80': '72mm', A4: '180mm' }

const Receipt = forwardRef<HTMLDivElement, { sale: Sale; settings: Settings; copy?: boolean }>(function Receipt({ sale, settings: s, copy }, ref) {
  const [qr, setQr] = useState('')
  useEffect(() => {
    setQr('')
    if (!s.qrOnReceipt || !s.promptpayId) return
    let live = true
    QRCode.toDataURL(generatePayload(s.promptpayId.replace(/\D/g, ''), { amount: sale.total / 100 }), { width: 200, margin: 1 }).then((u) => live && setQr(u)).catch(() => {})
    return () => { live = false }
  }, [s.qrOnReceipt, s.promptpayId, sale.total])
  const transfer = sale.payments.find((p) => p.method === 'transfer')?.amount
  const itemDiscount = sale.items.reduce((a, i) => a + i.discount, 0)

  return (
    <div ref={ref} className="receipt" style={{ width: width[s.paper], boxSizing: 'content-box', padding: s.paper === 'A4' ? 0 : '2mm', fontSize: s.paper === '58' ? 11 : s.paper === '80' ? 13 : 15 }}>
      <div style={{ textAlign: 'center' }}>
        {s.logo && <img src={s.logo} alt="" style={{ maxWidth: '60%', maxHeight: 80, margin: '0 auto' }} />}
        <div style={{ fontWeight: 700, fontSize: '1.3em' }}>{s.shopName}</div>
        {s.address && <div style={{ whiteSpace: 'pre-line' }}>{s.address}</div>}
        {s.phone && <div>โทร {s.phone}</div>}
        {s.taxId && <div>เลขประจำตัวผู้เสียภาษี {s.taxId}</div>}
        {copy && <div style={{ fontWeight: 700 }}>*** สำเนา ***</div>}
        {sale.status === 'void' && <div style={{ fontWeight: 700, fontSize: '1.3em' }}>*** ยกเลิก ***</div>}
      </div>
      <Hr />
      <div>เลขที่ {sale.receiptNo}</div>
      <div>{thDateTime(sale.createdAt)}</div>
      {sale.cashier && <div>พนักงานขาย {sale.cashier}</div>}
      <Hr />
      {sale.items.map((i, n) => (
        <div key={n}>
          <div>{i.name}{i.baseQty !== i.qty ? ` (${i.unitLabel} ${qtyText(i.baseQty / i.qty)})` : ''}</div>
          <div style={{ paddingLeft: 12 }}><Row a={`${qtyText(i.qty)} x ${money(i.unitPrice)}`} b={money(i.lineTotal + i.discount)} /></div>
          {i.discount > 0 && <div style={{ paddingLeft: 12 }}><Row a="ส่วนลดรายการ" b={`-${money(i.discount)}`} /></div>}
        </div>
      ))}
      <Hr />
      <Row a={`รวม ${sale.items.length} รายการ`} b={money(sale.subtotal + itemDiscount)} />
      {itemDiscount + sale.discount > 0 && <Row a="ส่วนลด" b={`-${money(itemDiscount + sale.discount)}`} />}
      <Row a="ยอดสุทธิ" b={money(sale.total)} bold />
      {sale.vat > 0 && <><Row a="มูลค่าก่อน VAT" b={money(sale.total - sale.vat)} /><Row a="VAT 7%" b={money(sale.vat)} /></>}
      {sale.cashReceived > 0 && <Row a="เงินสด" b={money(sale.cashReceived)} />}
      {transfer ? <Row a="โอน/พร้อมเพย์" b={money(transfer)} /> : null}
      {sale.cashReceived > 0 && <Row a="เงินทอน" b={money(sale.change)} />}
      <Hr />
      <div style={{ textAlign: 'center', whiteSpace: 'pre-line' }}>{s.footer}</div>
      {qr && <img src={qr} alt="QR พร้อมเพย์" style={{ width: '32mm', margin: '4px auto 0', display: 'block' }} />}
    </div>
  )
})
export default Receipt
