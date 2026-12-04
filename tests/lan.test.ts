// เปิดเซิร์ฟเวอร์จริง (dist-lan/server.mjs) แล้วเรียกเหมือนเครื่องลูก — ต้อง npm run build:lan ก่อน
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { request as http } from 'node:http'
import { request as https } from 'node:https'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'pos-lan-'))
const PORT = 18443, HTTP = 18080
let server: ChildProcess
let ca = ''

async function start() {
  server = spawn(process.execPath, [resolve('dist-lan/server.mjs')], {
    env: { ...process.env, POS_DATA: dir, POS_PORT: String(PORT), POS_HTTP_PORT: String(HTTP) }, stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise<void>((ok, bad) => {
    server.stdout!.on('data', (d) => String(d).includes('ข้อมูลอยู่ที่') && ok())
    server.on('exit', (c) => bad(new Error(`server exit ${c}`)))
  })
  ca = readFileSync(join(dir, 'certs/ca.crt'), 'utf8')
}
const stop = () => new Promise<void>((ok) => { server.on('exit', () => ok()); server.kill() })

function call(path: string, body?: unknown, token = '', headers: Record<string, string> = {}) {
  return new Promise<{ status: number; data: any; raw: string }>((ok, bad) => {
    const req = https({
      host: 'localhost', port: PORT, path, ca, method: body === undefined ? 'GET' : 'POST', agent: false,
      headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    }, (res) => {
      let raw = ''
      res.on('data', (c) => (raw += c))
      res.on('end', () => { let data: any; try { data = JSON.parse(raw) } catch { /* ไฟล์ */ } ok({ status: res.statusCode!, data, raw }) })
    })
    req.on('error', bad)
    req.end(body === undefined ? undefined : JSON.stringify(body))
  })
}
async function rpc(token: string, method: string, ...args: unknown[]) {
  const r = await call('/api/rpc', { method, args }, token)
  if (r.status !== 200) throw new Error(r.data.error)
  return r.data.result
}

let owner = '', staff = '', staff2 = '', pid = 0
const product = { name: 'น้ำอัดลม', baseUnit: 'ขวด', barcodes: ['111'], packUnits: [{ name: 'ลัง', qty: 24 }], cost: 1000, price: 1500, stock: 1, minStock: 0, allowDecimal: false, active: true }
const cart = (qty = 1, patch = {}) => ({ discountType: 'baht', discountValue: 0, lines: [{ key: 'a', productId: pid, name: 'x', unitLabel: 'ขวด', unitQty: 1, qty, unitPrice: 1500, discount: 0, allowDecimal: false, ...patch }] })
const sell = (token: string, rid: string, c = cart(), total = 1500) => rpc(token, 'sales.createSale', c, [{ method: 'cash', amount: total }], total, rid)

beforeAll(async () => {
  await start()
  owner = (await call('/api/setup', { name: 'เจ้าของ', pin: '1234' })).data.token
  const a = await rpc(owner, 'users.save', { name: 'ก', pin: '1111', role: 'staff' })
  const b = await rpc(owner, 'users.save', { name: 'ข', pin: '2222', role: 'staff' })
  staff = (await call('/api/login', { userId: a, pin: '1111' })).data.token
  staff2 = (await call('/api/login', { userId: b, pin: '2222' })).data.token
  pid = await rpc(owner, 'products.saveProduct', product)
})
afterAll(async () => { await stop(); rmSync(dir, { recursive: true, force: true }) })

describe('เครื่องกลาง', () => {
  it('ต้องล็อกอิน, ตั้งเจ้าของซ้ำไม่ได้, ฟอร์มข้ามเว็บถูกปฏิเสธ', async () => {
    expect((await call('/api/rpc', { method: 'products.listProducts', args: [] })).status).toBe(401)
    expect((await call('/api/setup', { name: 'x', pin: '9999' })).data.error).toContain('แล้ว')
    expect((await call('/api/login', { userId: 1, pin: '1234' }, '', { 'content-type': 'text/plain' })).status).toBe(400)
    expect((await call('/api/rpc', { method: '__proto__', args: [] }, owner)).status).toBe(404)
  })

  it('พนักงานไม่เห็นต้นทุนและทำงานเจ้าของไม่ได้', async () => {
    expect((await rpc(staff, 'products.listProducts'))[0].cost).toBe(0)
    expect((await rpc(owner, 'products.listProducts'))[0].cost).toBe(1000)
    for (const m of ['products.saveProduct', 'stock.receiveStock', 'reports.salesReport', 'backup.exportData', 'users.list', 'sales.voidSale', 'settings.saveSettings']) {
      await expect(rpc(staff, m, {})).rejects.toThrow('เฉพาะเจ้าของร้าน')
    }
  })

  it('ราคาและหน่วยจากเครื่องลูกถูกตรวจ', async () => {
    await expect(sell(staff, 'p1', cart(1, { unitPrice: 1 }), 1)).rejects.toThrow('ราคา')
    await expect(sell(staff, 'p2', cart(1, { unitLabel: 'โหล' }))).rejects.toThrow('หน่วย')
    await expect(sell(staff, 'p3', cart(-1), -1500)).rejects.toThrow()
  })

  it('สองเครื่องขายชิ้นสุดท้ายพร้อมกัน สำเร็จเครื่องเดียว', async () => {
    const results = await Promise.allSettled([sell(staff, 'r1'), sell(staff2, 'r2')])
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect((await rpc(owner, 'products.getProduct', pid)).stock).toBe(0)
  })

  it('ส่งคำขอเดิมซ้ำไม่เกิดบิลซ้อน, บันทึกคนขาย, ต้นทุนถูกซ่อน', async () => {
    await rpc(owner, 'stock.receiveStock', [{ productId: pid, unitName: 'ลัง', unitQty: 24, qty: 1 }])
    const one = await sell(staff, 'same')
    const two = await sell(staff, 'same')
    expect(two.id).toBe(one.id)
    expect(one.cashier).toBe('ก')
    expect(one.items[0].unitCost).toBe(0)
    expect((await rpc(owner, 'sales.getSale', one.id)).items[0].unitCost).toBe(1000)
    expect((await rpc(owner, 'products.getProduct', pid)).stock).toBe(23)
    await rpc(owner, 'sales.voidSale', one.id, 'ทดสอบ')
    const voided = await rpc(owner, 'sales.getSale', one.id)
    expect([voided.status, voided.voidedBy]).toEqual(['void', 'เจ้าของ'])
  })

  it('พนักงานดึงยอดขายรวมสำหรับปุ่มขายบ่อยได้', async () => {
    const r = await rpc(staff, 'stock.soldSince', 0, null)
    expect(r.sold[pid]).toBeGreaterThan(0)
    expect(Object.keys(r).sort()).toEqual(['firstSaleAt', 'sold'])
  })
  it('แจ้งเครื่องอื่นเมื่อข้อมูลเปลี่ยน', async () => {
    const got = new Promise<void>((ok, bad) => {
      const req = https({ host: 'localhost', port: PORT, path: `/api/events?token=${staff2}`, ca, agent: false }, (res) => {
        res.on('data', (d) => { if (String(d).includes('change')) { req.destroy(); ok() } })
        void sell(staff, 'sse').catch(bad)
      })
      req.on('error', () => {})
      req.end()
    })
    await got
  })

  it('ข้อมูลอยู่ครบหลังรีสตาร์ต, สำรองและกู้คืนได้', async () => {
    const json = await rpc(owner, 'backup.exportData')
    await stop()
    await start()
    expect((await rpc(owner, 'products.getProduct', pid)).stock).toBe(23)
    await rpc(owner, 'backup.clearAll')
    expect(await rpc(owner, 'products.listProducts')).toEqual([])
    await rpc(owner, 'backup.importData', json)
    expect((await rpc(owner, 'products.getProduct', pid)).stock).toBe(23)
    await expect(rpc(owner, 'backup.importData', '{"app":"x"}')).rejects.toThrow()
    expect(readdirSync(join(dir, 'backups')).some((f) => f.startsWith('before-change-'))).toBe(true)
  })

  it('ข้อมูลตัวอย่าง + รายงานทำงานบน SQLite', async () => {
    await rpc(owner, 'backup.clearAll')
    await rpc(owner, 'seed.loadSample')
    const now = Date.now()
    const r = await rpc(owner, 'reports.salesReport', 'custom', { from: now - 90 * 86_400_000, to: now + 86_400_000 })
    expect(r.summary.bills).toBeGreaterThan(100)
    expect(r.series.reduce((a: number, x: any) => a + x.net, 0)).toBe(r.summary.net)
    const list = await rpc(owner, 'products.listProducts')
    expect((await rpc(staff, 'products.findByBarcode', list[0].packUnits[0]?.barcode ?? list[0].barcodes[0])).product.id).toBe(list[0].id)
    expect((await rpc(owner, 'stock.listMovements', { productId: list[0].id, limit: 5 })).length).toBe(5)
    expect((await rpc(staff, 'sales.searchSales', 'S-', null)).length).toBe(200)
  })

  it('ปิดบัญชีแล้วถูกเตะออก, PIN ผิดหลายครั้งถูกล็อก', async () => {
    const users = await rpc(owner, 'users.list')
    const b = users.find((u: any) => u.name === 'ข')
    await rpc(owner, 'users.save', { ...b, active: false })
    expect((await call('/api/rpc', { method: 'products.listProducts', args: [] }, staff2)).status).toBe(401)
    const a = users.find((u: any) => u.name === 'ก')
    for (let i = 0; i < 5; i++) await call('/api/login', { userId: a.id, pin: '0000' })
    expect((await call('/api/login', { userId: a.id, pin: '1111' })).data.error).toContain('รอ')
    await expect(rpc(owner, 'users.save', { ...users[0], role: 'staff' })).rejects.toThrow('อย่างน้อย')
  })

  it('เสิร์ฟแอป, กันอ่านไฟล์นอกโฟลเดอร์, HTTP ให้เฉพาะใบรับรอง', async () => {
    expect((await call('/')).raw).toContain('id="root"')
    expect((await call('/..%2f..%2fserver.mjs')).status).toBe(404)
    const page = await new Promise<string>((ok) => http(`http://localhost:${HTTP}/ca.crt`, (r) => { let s = ''; r.on('data', (c) => (s += c)); r.on('end', () => ok(s)) }).end())
    expect(page).toContain('BEGIN CERTIFICATE')
    expect(page).not.toContain('PRIVATE')
  })
})
