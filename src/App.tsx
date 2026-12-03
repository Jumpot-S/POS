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
import Sale from './pages/Sale'
import Stock from './pages/Stock'
import Products from './pages/Products'
import ReceiptPage from './pages/ReceiptPage'
import Bills from './pages/Bills'
import More from './pages/More'
import SettingsPage from './pages/Settings'

const Reports = lazy(() => import('./pages/Reports'))

const nav = [
  { to: '/', icon: '🛒', label: 'ขาย' },
  { to: '/stock', icon: '📦', label: 'สต็อก' },
  { to: '/products', icon: '🏷️', label: 'สินค้า' },
  { to: '/reports', icon: '📊', label: 'รายงาน' },
  { to: '/more', icon: '☰', label: 'เพิ่มเติม' },
]

function UpdateBanner() {
  const { needRefresh: [need], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) { if (reg) setInterval(() => { if (navigator.onLine) void reg.update() }, 3600_000) },
  })
  if (!need) return null
  return (
    <div className="no-print flex items-center justify-center gap-3 bg-amber-300 p-2 font-bold">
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
  const remind = useLiveQuery(() => needsBackup(settings.lastBackupAt), [settings.lastBackupAt, now])
  useEffect(() => setSoundEnabled(settings.sound), [settings.sound])
  useEffect(() => { setNow(Date.now()) }, [pathname])
  useEffect(() => { document.title = `${settings.shopName} POS` }, [settings.shopName])

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid h-16 auto-cols-fr grid-flow-col border-t bg-white pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:flex md:h-dvh md:w-28 md:shrink-0 md:flex-col md:border-t-0 md:border-r">
        <div className="hidden truncate p-3 text-center font-bold text-blue-800 md:block">{settings.shopName}</div>
        {items.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => `flex flex-col items-center justify-center text-sm md:min-h-20 ${isActive ? 'bg-blue-50 font-bold text-blue-800' : 'text-slate-600'}`}>
            <span className="text-xl">{n.icon}</span>{n.label}
          </NavLink>
        ))}
      </nav>
      <main className="min-w-0 flex-1 pb-20 md:pb-0">
        <UpdateBanner />
        {remind && pathname !== '/settings' && (
          <NavLink to="/settings" className="no-print block bg-orange-100 p-2 text-center text-sm font-bold text-orange-800">⚠️ ไม่ได้สำรองข้อมูลเกิน 7 วัน แตะเพื่อสำรอง</NavLink>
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
