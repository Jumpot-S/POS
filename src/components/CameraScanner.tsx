import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode, Html5QrcodeSupportedFormats as F } from 'html5-qrcode'
import { beep } from '../lib/sound'
import { toast } from './ui'

const formats = [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.ITF]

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
  const [stalled, setStalled] = useState(false) // ได้สิทธิ์กล้องแล้วแต่ภาพไม่ขึ้น (พบบน iPhone)
  const [attempt, setAttempt] = useState(0)
  const [reading, setReading] = useState(false)
  const picking = useRef(false) // กำลังเปิดกล้องของเครื่องเพื่อถ่ายรูป

  useEffect(() => {
    let cancelled = false
    const el = document.createElement('div')
    el.id = `scan-${Math.random().toString(36).slice(2)}`
    box.current!.appendChild(el)
    let s: Html5Qrcode | null = null
    let watchdog = 0
    setStalled(false)
    setError('')
    enqueue(async () => {
      if (cancelled) return
      s = new Html5Qrcode(el.id, {
        verbose: false,
        formatsToSupport: formats,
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
        // iOS: ย้ำคุณสมบัติให้เล่นวิดีโอในหน้า แล้วตรวจว่าภาพมาจริง
        const video = el.querySelector('video')
        if (video) {
          video.autoplay = true
          video.setAttribute('playsinline', '')
          video.setAttribute('webkit-playsinline', '')
          void video.play().catch(() => {})
        }
        watchdog = window.setTimeout(() => setStalled(!video || video.paused || video.readyState < 2), 2500)
        const caps = s.getRunningTrackCapabilities() as MediaTrackCapabilities & { torch?: boolean }
        setTorch(caps.torch ? false : null)
        // ห้ามใช้ Html5Qrcode.getCameras(): มันเรียก getUserMedia ซ้ำ ทำให้ iOS ตัดภาพของกล้องที่เปิดอยู่
        const list = await navigator.mediaDevices.enumerateDevices()
        setCameras(list.filter((d) => d.kind === 'videoinput' && d.deviceId).map((d) => d.deviceId))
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
    const hide = () => { if (document.hidden && !picking.current) close.current() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', stop)
    return () => {
      cancelled = true
      clearTimeout(watchdog)
      scanner.current = null
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', stop)
      void stop()
    }
  }, [camera, attempt])

  const resume = async () => {
    const video = box.current?.querySelector('video')
    try {
      await video?.play()
      if (video && video.readyState >= 2) return setStalled(false)
    } catch { /* เริ่มกล้องใหม่ด้านล่าง */ }
    setAttempt((n) => n + 1)
  }
  /** ทางสำรอง: ใช้แอปกล้องของเครื่องถ่ายรูป แล้วอ่านบาร์โค้ดจากรูป */
  const scanPhoto = async (file: File) => {
    setReading(true)
    const el = document.createElement('div')
    el.id = `photo-${Math.random().toString(36).slice(2)}`
    // ต้องกว้างพอ ไม่อย่างนั้นรูปถูกย่อจนอ่านบาร์โค้ดเส้นไม่ออก
    el.style.cssText = 'position:fixed;left:-9999px;top:0;width:1000px;height:1000px'
    document.body.appendChild(el)
    try {
      const code = await new Html5Qrcode(el.id, { verbose: false, formatsToSupport: formats }).scanFile(file, false)
      cb.current(code)
    } catch {
      beep(false)
      toast('อ่านบาร์โค้ดจากรูปไม่ได้ ถ่ายใหม่ให้บาร์โค้ดชัดและเต็มกรอบ', false)
    } finally {
      el.remove()
      setReading(false)
    }
  }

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
      {/* จัดภาพกึ่งกลาง ให้กรอบสแกนอยู่ในส่วนที่มองเห็นเสมอ */}
      <div className="relative flex h-[38dvh] items-center overflow-hidden">
        <div ref={box} className="mx-auto w-full max-w-lg shrink-0" />
        {(stalled || error) && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black p-4 text-center">
            <p>{error || 'ภาพจากกล้องไม่ขึ้น'}</p>
            <button type="button" className="btn text-slate-900" onClick={resume}>▶ ลองเปิดกล้องอีกครั้ง</button>
            <p className="text-sm">หรือกด "ถ่ายรูปบาร์โค้ด" ด้านล่าง</p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap justify-center gap-2 p-2 text-slate-900">
        <label className="btn cursor-pointer" onClick={() => { picking.current = true }}>
          {reading ? 'กำลังอ่าน…' : '📸 ถ่ายรูปบาร์โค้ด'}
          <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => {
            picking.current = false
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void scanPhoto(file)
          }} />
        </label>
        {torch !== null && <button type="button" className="btn" onClick={toggleTorch}>🔦 {torch ? 'ปิดไฟ' : 'เปิดไฟ'}</button>}
        {cameras.length > 1 && <button type="button" className="btn" onClick={switchCamera}>🔄 สลับกล้อง</button>}
        <button type="button" className="btn" onClick={onClose}>ปิดกล้อง</button>
      </div>
    </div>
  )
}
