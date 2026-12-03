// เครื่องกลาง POS: HTTPS (แอป + API) และ HTTP (หน้าติดตั้งใบรับรอง)
import { createServer as createHttp, type IncomingMessage, type ServerResponse } from 'node:http'
import { createServer as createHttps } from 'node:https'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AppError, openDatabase } from './db'
import { createAuth } from './auth'
import { createApi } from './api'
import { ensureCerts, lanAddresses } from './certs'
import { exportData } from '../src/services/backup'
import { dayKey } from '../src/lib/date'

const dataDir = process.env.POS_DATA || join(homedir(), 'POS-data')
const appDir = process.env.POS_APP || join(dirname(fileURLToPath(import.meta.url)), 'app')
const PORT = Number(process.env.POS_PORT || 8443)
const HTTP_PORT = Number(process.env.POS_HTTP_PORT || 8080)
const backupDir = join(dataDir, 'backups')
mkdirSync(backupDir, { recursive: true })

const sql = openDatabase(join(dataDir, 'pos.db'))
const auth = createAuth(sql)
const api = createApi(sql, auth)
const certs = ensureCerts(join(dataDir, 'certs'))

// ประมวลผลทีละคำขอ: กันสองเครื่องตัดสต็อกพร้อมกัน
let queue: Promise<unknown> = Promise.resolve()
function exclusive<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job)
  queue = run.catch(() => {})
  return run
}

async function writeBackup(name: string) {
  writeFileSync(join(backupDir, name), await exportData())
}
async function dailyBackup() {
  const name = `pos-backup-${dayKey(Date.now())}.json`
  if (existsSync(join(backupDir, name))) return
  await writeBackup(name)
  const old = readdirSync(backupDir).filter((f) => /^pos-backup-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(0, -30)
  for (const f of old) unlinkSync(join(backupDir, f))
}

/* ---------- อัปเดตหน้าจอทุกเครื่อง (SSE) ---------- */
const clients = new Map<ServerResponse, string>()
function broadcast() {
  for (const [res, token] of clients) {
    if (!auth.user(token)) { res.end('event: logout\ndata: 1\n\n'); clients.delete(res) }
    else res.write('data: change\n\n')
  }
}
setInterval(() => { for (const res of clients.keys()) res.write(': ping\n\n') }, 20_000).unref()

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body ?? null))
}

async function body(req: IncomingMessage, limit: number): Promise<any> {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('คำขอไม่ถูกต้อง')
  const chunks: Buffer[] = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > limit) throw new AppError('ข้อมูลใหญ่เกินไป')
    chunks.push(c)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { throw new AppError('คำขอไม่ถูกต้อง') }
}

const isLocal = (req: IncomingMessage) =>
  ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')

async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL) {
  const token = req.headers.authorization?.replace(/^Bearer /, '')
  if (url.pathname === '/api/state') {
    return json(res, 200, { needsSetup: auth.needsSetup(), canSetup: isLocal(req), users: auth.names(), me: auth.user(token) ?? null })
  }
  if (url.pathname === '/api/events') {
    const t = url.searchParams.get('token') ?? ''
    if (!auth.user(t)) return json(res, 401, { error: 'กรุณาเข้าสู่ระบบ' })
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
    res.write('retry: 2000\n\n')
    clients.set(res, t)
    req.on('close', () => clients.delete(res))
    return
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'คำขอไม่ถูกต้อง' })
  if (url.pathname === '/api/setup') {
    if (!isLocal(req)) throw new AppError('ตั้งเจ้าของร้านได้จากเครื่องกลางเท่านั้น (https://localhost)')
    const b = await body(req, 10_000)
    return json(res, 200, auth.setup(b.name, b.pin))
  }
  if (url.pathname === '/api/login') {
    const b = await body(req, 10_000)
    return json(res, 200, auth.login(Number(b.userId), b.pin))
  }
  const user = auth.user(token)
  if (!user) return json(res, 401, { error: 'กรุณาเข้าสู่ระบบ' })
  if (url.pathname === '/api/logout') { auth.logout(token!); return json(res, 200, {}) }
  if (url.pathname !== '/api/rpc') return json(res, 404, { error: 'ไม่พบคำสั่ง' })

  const b = await body(req, user.role === 'owner' ? 80_000_000 : 1_000_000)
  const method = Object.hasOwn(api, b.method) ? api[b.method] : undefined
  if (!method || !Array.isArray(b.args)) return json(res, 404, { error: 'ไม่พบคำสั่ง' })
  const result = await exclusive(async () => {
    // ตรวจสิทธิ์อีกครั้งตอนถึงคิว
    const current = auth.user(token)
    if (!current || (method.owner && current.role !== 'owner')) throw new AppError('เฉพาะเจ้าของร้าน')
    if (method.backupFirst) await writeBackup(`before-change-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
    return method.run(b.args, current)
  })
  json(res, 200, { result })
  if (method.write) broadcast()
}

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
}
function serveFile(res: ServerResponse, pathname: string) {
  const path = join(appDir, normalize(pathname === '/' ? 'index.html' : pathname))
  if (!path.startsWith(appDir + sep) || !existsSync(path) || !statSync(path).isFile()) {
    res.writeHead(404)
    return res.end('Not found')
  }
  res.writeHead(200, {
    'content-type': types[extname(path)] ?? 'application/octet-stream',
    'cache-control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
  })
  res.end(readFileSync(path))
}

const https = createHttps({ key: certs.key, cert: certs.cert }, async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'https://pos')
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url)
    else serveFile(res, decodeURIComponent(url.pathname))
  } catch (e) {
    if (!(e instanceof AppError)) console.error(e)
    if (!res.headersSent) json(res, e instanceof AppError ? 400 : 500, { error: e instanceof AppError ? e.message : 'เครื่องกลางเกิดข้อผิดพลาด' })
    else res.end()
  }
})

const addresses = () => lanAddresses().map((ip) => `https://${ip}:${PORT}`)

// HTTP ให้ดาวน์โหลดใบรับรองก่อนที่มือถือจะเชื่อถือ HTTPS (ไม่มีข้อมูลร้าน)
const http = createHttp((req, res) => {
  if (req.url === '/ca.crt') {
    res.writeHead(200, { 'content-type': 'application/x-x509-ca-cert', 'content-disposition': 'attachment; filename="pos-ca.crt"' })
    return res.end(certs.ca)
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:18px sans-serif;padding:16px;line-height:1.7">
<h2>ติดตั้งเครื่องลูก POS</h2>
<p><b>1.</b> <a href="/ca.crt">ดาวน์โหลดใบรับรองของร้าน</a></p>
<p><b>2. iPhone:</b> ตั้งค่า → ดาวน์โหลดโปรไฟล์แล้ว → ติดตั้ง<br>จากนั้น ตั้งค่า → ทั่วไป → เกี่ยวกับ → การตั้งค่าการเชื่อถือใบรับรอง → เปิดใบรับรอง POS</p>
<p><b>2. Android:</b> ตั้งค่า → ค้นหา "ใบรับรอง CA" → ติดตั้ง → เลือกไฟล์ pos-ca.crt</p>
<p><b>3.</b> เปิดแอป: ${addresses().map((a) => `<a href="${a}">${a}</a>`).join(' หรือ ') || 'ไม่พบ IP ในวง LAN'}</p></body>`)
})

const fail = (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? 'พอร์ตถูกใช้อยู่ (โปรแกรมอาจเปิดอยู่แล้ว)' : e)
  process.exit(1)
}
https.on('error', fail)
http.on('error', fail)
https.listen(PORT, () => {
  http.listen(HTTP_PORT, () => {
    console.log('\n=== POS เครื่องกลางทำงานแล้ว (อย่าปิดหน้าต่างนี้) ===')
    console.log(`บนเครื่องนี้:      https://localhost:${PORT}`)
    for (const a of addresses()) console.log(`เครื่องลูกเปิด:    ${a}`)
    for (const ip of lanAddresses()) console.log(`ติดตั้งใบรับรอง:  http://${ip}:${HTTP_PORT}`)
    console.log(`ข้อมูลอยู่ที่:       ${dataDir}\n`)
  })
})

const backupTick = () => void exclusive(dailyBackup).catch((e) => console.error('สำรองข้อมูลไม่สำเร็จ', e))
backupTick()
setInterval(backupTick, 3600_000).unref()
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { sql.close(); process.exit(0) })
