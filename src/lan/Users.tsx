import { useState } from 'react'
import { useLiveQuery } from './liveQuery'
import { read, write } from './client'
import { Field, Modal, run } from '../components/ui'

interface Row { id?: number; name: string; role: 'owner' | 'staff'; active: boolean; pin?: string }

export default function Users() {
  const users = useLiveQuery(() => read<Row[]>('users.list'))
  const [edit, setEdit] = useState<Row>()
  return (
    <div className="mx-auto max-w-xl space-y-3 p-3">
      <h1 className="text-xl font-bold">ผู้ใช้และสิทธิ์</h1>
      <p className="text-sm text-slate-500">พนักงาน: ขาย พิมพ์ใบเสร็จ พักบิล ดูสต็อก · เจ้าของ: ทำได้ทุกอย่าง</p>
      <button className="btn btn-primary" onClick={() => setEdit({ name: '', role: 'staff', active: true })}>＋ เพิ่มผู้ใช้</button>
      <ul className="card divide-y !p-0">
        {users?.map((u) => (
          <li key={u.id}>
            <button className="flex min-h-14 w-full justify-between p-3 text-left" onClick={() => setEdit(u)}>
              <b>{u.name}</b><span>{u.role === 'owner' ? 'เจ้าของ' : 'พนักงาน'}{!u.active && ' (ปิดใช้)'}</span>
            </button>
          </li>
        ))}
      </ul>
      {edit && (
        <Modal title={edit.id ? 'แก้ไขผู้ใช้' : 'เพิ่มผู้ใช้'} onClose={() => setEdit(undefined)}>
          <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await run(() => write('users.save', edit), 'บันทึกแล้ว')) setEdit(undefined) }}>
            <Field label="ชื่อ"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label={edit.id ? 'PIN ใหม่ (เว้นว่าง = เท่าเดิม)' : 'PIN 4–6 หลัก'}><input className="input" type="password" inputMode="numeric" maxLength={6} autoComplete="new-password" value={edit.pin ?? ''} onChange={(e) => setEdit({ ...edit, pin: e.target.value })} /></Field>
            <Field label="สิทธิ์"><select className="input" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as Row['role'] })}><option value="staff">พนักงาน</option><option value="owner">เจ้าของ</option></select></Field>
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />เปิดใช้งาน</label>
            <button className="btn btn-primary w-full">บันทึก</button>
          </form>
        </Modal>
      )}
    </div>
  )
}
