import { useState, useSyncExternalStore } from 'react'
import { Download, LogOut, Users, Moon, ReceiptText, Settings as SettingsIcon, Sun, SunMoon } from 'lucide-react'
import { getTheme, saveTheme } from '../lib/theme'
import { Link } from 'react-router-dom'
import { canInstall, onInstallChange, promptInstall } from '../lib/install'
import { isStaff, session } from '../lib/role'

export default function More() {
  const installable = useSyncExternalStore(onInstallChange, canInstall)
  const [theme, setTheme] = useState(getTheme)
  const standalone = matchMedia('(display-mode: standalone)').matches
  return (
    <div className="mx-auto max-w-xl space-y-3 p-3">
      <Link to="/bills" className="btn min-h-16 w-full text-lg"><ReceiptText />บิลย้อนหลัง / ยกเลิกบิล</Link>
      {!isStaff() && <Link to="/settings" className="btn min-h-16 w-full text-lg"><SettingsIcon />ตั้งค่า และสำรองข้อมูล</Link>}
      {session.role === 'owner' && <Link to="/users" className="btn min-h-16 w-full text-lg"><Users />ผู้ใช้และสิทธิ์</Link>}
      {session.logout && <button className="btn min-h-16 w-full text-lg" onClick={session.logout}><LogOut />ออกจากระบบ ({session.name})</button>}
      {installable && <button className="btn btn-primary min-h-16 w-full text-lg" onClick={promptInstall}><Download />ติดตั้งแอปลงเครื่องนี้</button>}
      <div className="card space-y-2">
        <b>ธีมหน้าจอ (เครื่องนี้)</b>
        <div className="grid grid-cols-3 gap-2">
          {([['auto', 'อัตโนมัติ', SunMoon], ['light', 'สว่าง', Sun], ['dark', 'มืด', Moon]] as const).map(([k, label, Icon]) => (
            <button key={k} className={`btn !px-1 ${theme === k ? 'btn-on' : ''}`} aria-pressed={theme === k} onClick={() => { setTheme(k); saveTheme(k) }}><Icon size={18} />{label}</button>
          ))}
        </div>
      </div>
      {!standalone && (
        <div className="card space-y-1">
          <b>วิธีติดตั้งแอป</b>
          <p><b>iPhone / iPad (Safari):</b> ปุ่มแชร์ → "เพิ่มไปยังหน้าจอโฮม" (ติดตั้งก่อนเริ่มกรอกข้อมูล)</p>
          <p><b>Android (Chrome):</b> เมนู ⋮ → "ติดตั้งแอป"</p>
          <p><b>PC (Chrome / Edge):</b> ไอคอนติดตั้งท้ายช่อง URL</p>
        </div>
      )}
      <p className="text-center text-sm text-slate-500">เวอร์ชัน {__APP_VERSION__}</p>
    </div>
  )
}
