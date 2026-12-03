import { useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { canInstall, onInstallChange, promptInstall } from '../lib/install'
import { isStaff, session } from '../lib/role'

export default function More() {
  const installable = useSyncExternalStore(onInstallChange, canInstall)
  const standalone = matchMedia('(display-mode: standalone)').matches
  return (
    <div className="mx-auto max-w-xl space-y-3 p-3">
      <Link to="/bills" className="btn min-h-16 w-full text-lg">🧾 บิลย้อนหลัง / ยกเลิกบิล</Link>
      {!isStaff() && <Link to="/settings" className="btn min-h-16 w-full text-lg">⚙️ ตั้งค่า และสำรองข้อมูล</Link>}
      {session.role === 'owner' && <Link to="/users" className="btn min-h-16 w-full text-lg">👥 ผู้ใช้และสิทธิ์</Link>}
      {session.logout && <button className="btn min-h-16 w-full text-lg" onClick={session.logout}>🚪 ออกจากระบบ ({session.name})</button>}
      {installable && <button className="btn btn-primary min-h-16 w-full text-lg" onClick={promptInstall}>⬇️ ติดตั้งแอปลงเครื่องนี้</button>}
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
