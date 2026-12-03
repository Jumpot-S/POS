import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { AppError } from './db'

export type Role = 'owner' | 'staff'
export interface User { id: number; name: string; role: Role }
interface UserRow extends User { salt: string; hash: string; active: number }

const MONTH = 30 * 86_400_000
const digest = (t: string) => createHash('sha256').update(t).digest('hex')
const hashPin = (pin: string, salt: string) => scryptSync(pin, salt, 32).toString('hex')
const checkPin = (pin: unknown): pin is string => typeof pin === 'string' && /^\d{4,6}$/.test(pin)

export function createAuth(sql: DatabaseSync) {
  const fails = new Map<number, { n: number; until: number }>()
  const count = () => Number((sql.prepare('SELECT count(*) AS n FROM users').get() as { n: number }).n)
  const pub = (u: UserRow): User => ({ id: u.id, name: u.name, role: u.role })

  const session = (u: UserRow) => {
    const token = randomBytes(32).toString('hex')
    sql.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now())
    sql.prepare('INSERT INTO sessions (token, userId, expires) VALUES (?, ?, ?)').run(digest(token), u.id, Date.now() + MONTH)
    return { token, user: pub(u) }
  }

  function save(input: { id?: number; name?: string; role?: Role; pin?: string; active?: boolean }) {
    const name = String(input.name ?? '').trim()
    if (!name) throw new AppError('กรุณาใส่ชื่อผู้ใช้')
    const role: Role = input.role === 'owner' ? 'owner' : 'staff'
    const active = input.active === false ? 0 : 1
    if (input.pin !== undefined && input.pin !== '' && !checkPin(input.pin)) throw new AppError('PIN ต้องเป็นตัวเลข 4–6 หลัก')
    if (sql.prepare('SELECT 1 FROM users WHERE name = ? AND id != ?').get(name, input.id ?? 0)) throw new AppError('มีชื่อผู้ใช้นี้แล้ว')
    if (!input.id) {
      if (!checkPin(input.pin)) throw new AppError('PIN ต้องเป็นตัวเลข 4–6 หลัก')
      const salt = randomBytes(16).toString('hex')
      const r = sql.prepare('INSERT INTO users (name, role, salt, hash, active) VALUES (?, ?, ?, ?, ?)').run(name, role, salt, hashPin(input.pin, salt), active)
      return Number(r.lastInsertRowid)
    }
    const old = sql.prepare('SELECT * FROM users WHERE id = ?').get(input.id) as unknown as UserRow | undefined
    if (!old) throw new AppError('ไม่พบผู้ใช้')
    const others = Number((sql.prepare("SELECT count(*) AS n FROM users WHERE role = 'owner' AND active = 1 AND id != ?").get(old.id) as { n: number }).n)
    if (!others && (role !== 'owner' || !active)) throw new AppError('ต้องมีเจ้าของร้านที่ใช้งานได้อย่างน้อย 1 คน')
    const hash = input.pin ? hashPin(input.pin, old.salt) : old.hash
    sql.prepare('UPDATE users SET name = ?, role = ?, hash = ?, active = ? WHERE id = ?').run(name, role, hash, active, old.id)
    // เปลี่ยนสิทธิ์/PIN/ปิดบัญชี = ออกจากระบบทุกเครื่อง
    if (hash !== old.hash || role !== old.role || !active) sql.prepare('DELETE FROM sessions WHERE userId = ?').run(old.id)
    return old.id
  }

  return {
    needsSetup: () => count() === 0,
    names: () => sql.prepare('SELECT id, name FROM users WHERE active = 1 ORDER BY id').all(),
    list: () => (sql.prepare('SELECT id, name, role, active FROM users ORDER BY id').all() as unknown as UserRow[]).map((u) => ({ ...pub(u), active: !!u.active })),
    save,
    setup(name: string, pin: string) {
      if (count()) throw new AppError('ตั้งค่าเจ้าของร้านไปแล้ว')
      const id = save({ name, pin, role: 'owner' })
      return session(sql.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow)
    },
    login(userId: number, pin: string) {
      const f = fails.get(userId) ?? { n: 0, until: 0 }
      if (f.until > Date.now()) throw new AppError(`ใส่ PIN ผิดหลายครั้ง รออีก ${Math.ceil((f.until - Date.now()) / 60_000)} นาที`)
      const u = sql.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(Number(userId) || 0) as unknown as UserRow | undefined
      const ok = !!u && checkPin(pin) && timingSafeEqual(Buffer.from(hashPin(pin, u.salt), 'hex'), Buffer.from(u.hash, 'hex'))
      if (!ok) {
        f.n++
        if (f.n >= 5) { f.until = Date.now() + 5 * 60_000; f.n = 0 }
        fails.set(userId, f)
        throw new AppError('PIN ไม่ถูกต้อง')
      }
      fails.delete(userId)
      return session(u)
    },
    user(token: string | undefined): User | undefined {
      if (!token) return undefined
      const u = sql.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.userId WHERE s.token = ? AND s.expires > ? AND u.active = 1')
        .get(digest(token), Date.now()) as unknown as UserRow | undefined
      return u && pub(u)
    },
    logout: (token: string) => { sql.prepare('DELETE FROM sessions WHERE token = ?').run(digest(token)) },
  }
}
