import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode, Html5QrcodeSupportedFormats as F } from 'html5-qrcode'
import { beep } from '../lib/sound'

// ต่อคิวเปิด/ปิดกล้อง กันเปิดซ้อน (เช่นจาก React StrictMode)
let queue: Promise<unknown> = Promise.resolve()
const enqueue = (job: () => Promise<unknown>) => (queue = queue.then(job, job).catch(() => {}))

export default function CameraScanner({ onScan, onClose }: { onScan: (code: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const scanner = useRef<Html5Qrcode | null>(null)
  const cb = useRef(onScan)
  cb.current = onScan
  const close = useRef(onClose)
  close.current = onClose
  const last = useRef({ code: '', at: 0 })
  const [cameras, setCameras] = useState<string[]>([])
  const [camera, setCamera] = useState<string>()
  const [torch, setTorch] = useState<boolean | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    const el = document.createElement('div')
    el.id = `scan-${Math.random().toString(36).slice(2)}`
    box.current!.appendChild(el)
    let s: Html5Qrcode | null = null
    enqueue(async () => {
      if (cancelled) return
      s = new Html5Qrcode(el.id, {
        verbose: false,
        formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.ITF],
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      })
      try {
        await s.start(
          camera ?? { facingMode: 'environment' },
          { fps: 12, qrbox: (w, h) => ({ width: Math.floor(w * 0.85), height: Math.floor(Math.min(h * 0.6, w * 0.4)) }) },
          (code) => {
            const now = Date.now()
            // กันรหัสเดิมซ้ำ: ต้องเอาออกจากกล้องอย่างน้อย 1.5 วินาที
            const dup = code === last.current.code && now - last.current.at < 1500
            last.current = { code, at: now }
            if (!dup) cb.current(code)
          },
          () => {},
        )
        scanner.current = s
        setError('')
        const caps = s.getRunningTrackCapabilities() as MediaTrackCapabilities & { torch?: boolean }
        setTorch(caps.torch ? false : null)
        const list = await Html5Qrcode.getCameras()
        setCameras(list.map((c) => c.id))
      } catch {
        beep(false)
        setError('เปิดกล้องไม่ได้ ตรวจสอบว่าอนุญาตสิทธิ์กล้องแล้ว และเปิดผ่าน https ด้วย Chrome หรือ Safari')
      }
    })
    const stop = () => enqueue(async () => {
      if (s?.isScanning) await s.stop()
      s?.clear()
      s = null
      el.remove()
    })
    const hide = () => { if (document.hidden) close.current() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', stop)
    return () => {
      cancelled = true
      scanner.current = null
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', stop)
      void stop()
    }
  }, [camera])

  const switchCamera = () => {
    const cur = scanner.current?.getRunningTrackSettings().deviceId
    const next = cameras[(cameras.indexOf(cur ?? '') + 1) % cameras.length]
    if (next) setCamera(next)
  }
  const toggleTorch = async () => {
    try {
      await scanner.current?.applyVideoConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] })
      setTorch(!torch)
    } catch { setTorch(null) }
  }

  return (
    <div className="relative overflow-hidden rounded-xl bg-black text-white">
      <div ref={box} className="mx-auto max-h-[45dvh] max-w-lg overflow-hidden" />
      {error && <p className="p-4 text-center">{error}</p>}
      <div className="flex justify-center gap-2 p-2 text-slate-900">
        {torch !== null && <button type="button" className="btn" onClick={toggleTorch}>🔦 {torch ? 'ปิดไฟ' : 'เปิดไฟ'}</button>}
        {cameras.length > 1 && <button type="button" className="btn" onClick={switchCamera}>🔄 สลับกล้อง</button>}
        <button type="button" className="btn" onClick={onClose}>ปิดกล้อง</button>
      </div>
    </div>
  )
}
