import { lazy, Suspense, useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Overlays } from './components/ui'
import { needsBackup } from './services/backup'
import { useSettings } from './hooks'
import { setSoundEnabled } from './lib/sound'
import { isStaff, session } from './lib/role'
import Users from './pages/Users'
import { dayKey } from './lib/date'
import { Boxes, ChartColumn, Menu, ShoppingCart, Tag, TriangleAlert, X } from 'lucide-react'
import Sale from './pages/Sale'
import Stock from './pages/Stock'
import Products from './pages/Products'
import ReceiptPage from './pages/ReceiptPage'
import Bills from './pages/Bills'
import More from './pages/More'
import SettingsPage from './pages/Settings'

const SNOOZE = 'pos-backup-snooze'
const Reports = lazy(() => import('./pages/Reports'))

const nav = [
  { to: '/', icon: ShoppingCart, label: 'ขาย' },
  { to: '/stock', icon: Boxes, label: 'สต็อก' },
  { to: '/products', icon: Tag, label: 'สินค้า' },
  { to: '/reports', icon: ChartColumn, label: 'รายงาน' },
  { to: '/more', icon: Menu, label: 'เพิ่มเติม' },
]

function UpdateBanner() {
  const { needRefresh: [need], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) { if (reg) setInterval(() => { if (navigator.onLine) void reg.update() }, 3600_000) },
  })
  if (!need) return null
  return (
    <div className="no-print flex items-center justify-center gap-3 bg-amber-300 p-2 font-bold text-black">
      มีอัปเดตใหม่ <button className="btn btn-primary" onClick={() => updateServiceWorker(true)}>อัปเดตเลย</button>
    </div>
  )
}

const staffNav = ['/', '/products', '/more']

export default function App() {
  const settings = useSettings()
  const staff = isStaff()
  const items = staff ? nav.filter((n) => staffNav.includes(n.to)) : nav
  const { pathname } = useLocation()
  const [now, setNow] = useState(Date.now())
  const [snoozed, setSnoozed] = useState(() => localStorage.getItem(SNOOZE))
  const remind = useLiveQuery(() => needsBackup(settings.lastBackupAt), [settings.lastBackupAt, now])
  useEffect(() => setSoundEnabled(settings.sound), [settings.sound])
  useEffect(() => { setNow(Date.now()) }, [pathname])
  useEffect(() => { document.title = `${settings.shopName} POS` }, [settings.shopName])

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid h-16 auto-cols-fr grid-flow-col border-t bg-card pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:flex md:h-dvh md:w-28 md:shrink-0 md:flex-col md:border-t-0 md:border-r">
        <div className="hidden truncate p-3 text-center font-bold text-blue-800 md:block">{settings.shopName}</div>
        {items.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => `flex flex-col items-center justify-center text-sm md:min-h-20 ${isActive ? 'font-bold text-blue-800' : 'text-slate-600'}`}>
            {({ isActive }) => <>
              <span className={`mb-0.5 grid h-7 w-14 place-items-center rounded-full ${isActive ? 'bg-blue-100' : ''}`}><n.icon size={22} strokeWidth={isActive ? 2.5 : 2} /></span>{n.label}
            </>}
          </NavLink>
        ))}
      </nav>
      <main className="min-w-0 flex-1 pb-20 md:pb-0">
        <UpdateBanner />
        {remind && pathname !== '/settings' && pathname !== '/' && snoozed !== dayKey(now) && (
          <div className="no-print flex items-center bg-orange-100 text-sm font-bold text-orange-800">
            <NavLink to="/settings" className="flex flex-1 items-center justify-center gap-2 p-2"><TriangleAlert size={18} />ไม่ได้สำรองข้อมูลเกิน 7 วัน แตะเพื่อสำรอง</NavLink>
            <button className="grid size-11 place-items-center" aria-label="ซ่อนจนถึงพรุ่งนี้" onClick={() => { localStorage.setItem(SNOOZE, dayKey(Date.now())); setSnoozed(dayKey(Date.now())) }}><X size={18} /></button>
          </div>
        )}
        <Suspense fallback={<p className="p-6">กำลังโหลด…</p>}>
          <Routes>
            <Route path="/" element={<Sale />} />
            {!staff && <Route path="/stock" element={<Stock />} />}
            <Route path="/products" element={<Products />} />
            {!staff && <Route path="/reports" element={<Reports />} />}
            <Route path="/more" element={<More />} />
            <Route path="/bills" element={<Bills />} />
            <Route path="/receipt/:id" element={<ReceiptPage />} />
            {!staff && <Route path="/settings" element={<SettingsPage />} />}
            {session.role === 'owner' && <Route path="/users" element={<Users />} />}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
      <Overlays />
    </div>
  )
}
