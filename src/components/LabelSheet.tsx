import { useEffect, useRef, useState } from 'react'
import JsBarcode from 'jsbarcode'
import { Field, Modal, NumberInput } from './ui'
import { printElement } from '../lib/print'
import { money } from '../lib/money'

export default function LabelSheet({ code, name, price, onClose }: { code: string; name: string; price: number; onClose: () => void }) {
  const [count, setCount] = useState(12)
  const [svg, setSvg] = useState('')
  const sheet = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const opts = { width: 1.4, height: 40, fontSize: 12, margin: 4 }
    try { JsBarcode(el, code, { ...opts, format: /^\d{13}$/.test(code) ? 'EAN13' : 'CODE128' }) }
    catch { JsBarcode(el, code, { ...opts, format: 'CODE128' }) }
    setSvg(el.outerHTML)
  }, [code])
  return (
    <Modal title="พิมพ์สติกเกอร์บาร์โค้ด" onClose={onClose}>
      <Field label="จำนวนดวง"><NumberInput value={count} onValue={(n) => setCount(Math.min(200, Math.floor(n ?? 0)))} /></Field>
      <button type="button" className="btn btn-primary my-3 w-full" onClick={() => printElement(sheet.current!, 'A4')}>พิมพ์ (A4)</button>
      <div ref={sheet} className="flex flex-wrap gap-2 bg-white text-black">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="w-[45mm] break-inside-avoid border border-dashed p-1 text-center text-xs">
            <div className="truncate">{name}</div>
            <div className="flex justify-center [&>svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />
            <b>{money(price)} บาท</b>
          </div>
        ))}
      </div>
    </Modal>
  )
}
