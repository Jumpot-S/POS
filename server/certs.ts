// สร้างใบรับรองสำหรับใช้ในร้าน: CA (ติดตั้งในมือถือครั้งเดียว) + ใบรับรองเครื่องกลาง (ต่ออายุเอง)
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { hostname, networkInterfaces } from 'node:os'
import { join } from 'node:path'
import forge from 'node-forge'

const DAY = 86_400_000

export function lanAddresses() {
  return Object.values(networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))
    .map((i) => i!.address)
}

function keys() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  return { privatePem: privateKey, key: forge.pki.privateKeyFromPem(privateKey), pub: forge.pki.publicKeyFromPem(publicKey) }
}

function baseCert(pub: forge.pki.PublicKey, days: number) {
  const cert = forge.pki.createCertificate()
  cert.publicKey = pub
  cert.serialNumber = '01' + randomBytes(15).toString('hex')
  cert.validity.notBefore = new Date(Date.now() - DAY)
  cert.validity.notAfter = new Date(Date.now() + days * DAY)
  return cert
}

export function ensureCerts(dir: string) {
  mkdirSync(dir, { recursive: true })
  const file = (n: string) => join(dir, n)
  const read = (n: string) => readFileSync(file(n), 'utf8')

  if (!existsSync(file('ca.crt'))) {
    const k = keys()
    const ca = baseCert(k.pub, 3650)
    const name = [{ name: 'commonName', value: `POS Shop CA ${randomBytes(2).toString('hex')}` }] // ใช้ ASCII: ชื่อไทยทำให้ตรวจสายใบรับรองไม่ผ่าน
    ca.setSubject(name)
    ca.setIssuer(name)
    ca.setExtensions([
      { name: 'basicConstraints', cA: true, critical: true },
      { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
      { name: 'subjectKeyIdentifier' },
    ])
    ca.sign(k.key, forge.md.sha256.create())
    writeFileSync(file('ca.key'), k.privatePem, { mode: 0o600 })
    writeFileSync(file('ca.crt'), forge.pki.certificateToPem(ca))
  }

  const names = ['localhost', hostname().toLowerCase(), `${hostname().toLowerCase()}.local`].filter((n) => /^[a-z0-9.-]+$/.test(n))
  const ips = ['127.0.0.1', ...lanAddresses()]
  let meta: { names: string[]; ips: string[]; expires: number } | undefined
  try { meta = JSON.parse(read('server.json')) } catch { /* ยังไม่เคยสร้าง */ }
  const covered = meta && meta.expires > Date.now() + 30 * DAY && ips.every((i) => meta.ips.includes(i)) && names.every((n) => meta.names.includes(n))

  if (!covered) {
    const ca = forge.pki.certificateFromPem(read('ca.crt'))
    const caKey = forge.pki.privateKeyFromPem(read('ca.key'))
    const k = keys()
    const cert = baseCert(k.pub, 800) // iOS รับอายุไม่เกิน 825 วัน
    cert.setSubject([{ name: 'commonName', value: 'localhost' }])
    cert.setIssuer(ca.subject.attributes)
    cert.setExtensions([
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
      { name: 'extKeyUsage', serverAuth: true },
      { name: 'subjectKeyIdentifier' },
      { name: 'authorityKeyIdentifier', keyIdentifier: ca.generateSubjectKeyIdentifier().getBytes() },
      { name: 'subjectAltName', altNames: [...names.map((value) => ({ type: 2, value })), ...ips.map((ip) => ({ type: 7, ip }))] },
    ])
    cert.sign(caKey, forge.md.sha256.create())
    writeFileSync(file('server.key'), k.privatePem, { mode: 0o600 })
    writeFileSync(file('server.crt'), forge.pki.certificateToPem(cert))
    writeFileSync(file('server.json'), JSON.stringify({ names, ips, expires: cert.validity.notAfter.getTime() }))
  }
  return { key: read('server.key'), cert: read('server.crt') + read('ca.crt'), ca: read('ca.crt'), caFile: file('ca.crt') }
}
