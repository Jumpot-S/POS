// ตัวแทน Dexie บน SQLite: ให้ src/services รันบนเครื่องกลางได้โดยไม่ต้องแก้
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

export class AppError extends Error {}

type Row = Record<string, any>
let sql: DatabaseSync

const AUTO = ['products', 'categories', 'sales', 'stockMovements', 'stockReceipts', 'heldBills'] as const
const KEYED = ['settings', 'counters'] as const
const field = (f: string) => {
  if (!/^[A-Za-z]+$/.test(f)) throw new Error(`bad field ${f}`)
  return `json_extract(v, '$.${f}')`
}

class Collection {
  constructor(
    private table: Table,
    private where = '',
    private params: SQLInputValue[] = [],
    private order: string[] = ['k'],
    private desc = false,
    private filters: ((r: any) => boolean)[] = [],
    private max = Infinity,
  ) {}
  private with(p: { desc?: boolean; filter?: (r: any) => boolean; max?: number }) {
    return new Collection(this.table, this.where, this.params, this.order, p.desc ?? this.desc,
      p.filter ? [...this.filters, p.filter] : this.filters, p.max ?? this.max)
  }
  reverse() { return this.with({ desc: !this.desc }) }
  filter(fn: (r: any) => boolean) { return this.with({ filter: fn }) }
  limit(n: number) { return this.with({ max: n }) }
  private rows(limit = this.max): Row[] {
    const dir = this.desc ? ' DESC' : ''
    const q = `SELECT k, v FROM ${this.table.name}${this.where ? ` WHERE ${this.where}` : ''} ORDER BY ${this.order.map((o) => o + dir).join(', ')}`
    const out: Row[] = []
    if (limit <= 0) return out
    for (const r of sql.prepare(q).iterate(...this.params)) {
      const obj = this.table.parse(r as { k: number | string; v: string })
      if (this.filters.every((f) => f(obj))) out.push(obj)
      if (out.length >= limit) break
    }
    return out
  }
  async toArray(): Promise<any[]> { return this.rows() }
  async first(): Promise<any> { return this.rows(1)[0] }
  async count() { return this.rows().length }
  async modify(fn: (r: any) => void) {
    for (const r of this.rows()) { fn(r); await this.table.put(r) }
  }
}

class Table {
  constructor(readonly name: string, private auto: boolean) {}
  parse(r: { k: number | string; v: string }): Row {
    const obj = JSON.parse(r.v)
    obj[this.auto ? 'id' : 'key'] = r.k
    return obj
  }
  private key(obj: Row) { return obj[this.auto ? 'id' : 'key'] }
  private write(obj: Row, replace: boolean): any {
    const body = { ...obj }
    delete body[this.auto ? 'id' : 'key']
    const res = sql.prepare(`INSERT ${replace ? 'OR REPLACE ' : ''}INTO ${this.name} (k, v) VALUES (?, ?)`)
      .run(this.key(obj) ?? null, JSON.stringify(body))
    return this.key(obj) ?? Number(res.lastInsertRowid)
  }
  async get(k: number | string): Promise<any> {
    const r = sql.prepare(`SELECT k, v FROM ${this.name} WHERE k = ?`).get(k) as { k: number; v: string } | undefined
    return r && this.parse(r)
  }
  async add(obj: any): Promise<any> { return this.write(obj, false) }
  async put(obj: any): Promise<any> { return this.write(obj, true) }
  async bulkAdd(list: any[]) { for (const o of list) this.write(o, false) }
  async update(k: number | string, patch: any) {
    const old = await this.get(k)
    if (!old) return 0
    this.write({ ...old, ...patch }, true)
    return 1
  }
  async delete(k: number | string) { sql.prepare(`DELETE FROM ${this.name} WHERE k = ?`).run(k) }
  async clear() { sql.exec(`DELETE FROM ${this.name}`) }
  async count() { return Number((sql.prepare(`SELECT count(*) AS n FROM ${this.name}`).get() as { n: number }).n) }
  async toArray(): Promise<any[]> { return new Collection(this).toArray() }
  toCollection() { return new Collection(this) }
  filter(fn: (r: any) => boolean) { return new Collection(this).filter(fn) }
  orderBy(f: string) { return new Collection(this, '', [], [field(f), 'k']) }
  where(index: string) {
    const multi = this.name === 'products' && index === 'allBarcodes'
    const compound = /^\[(\w+)\+(\w+)\]$/.exec(index)
    const match = (values: SQLInputValue[]) => {
      const marks = values.map(() => '?').join(',')
      const cond = !values.length ? '0'
        : multi ? `EXISTS (SELECT 1 FROM json_each(v, '$.allBarcodes') WHERE json_each.value IN (${marks}))`
          : `${field(index)} IN (${marks})`
      return new Collection(this, cond, values)
    }
    return {
      equals: (value: SQLInputValue) => match([value]),
      anyOf: (values: SQLInputValue[]) => match(values),
      between: (lo: any, hi: any, incLo = true, incHi = false) => {
        const [lower, upper] = [incLo ? '>=' : '>', incHi ? '<=' : '<']
        if (compound) {
          const [a, b] = [field(compound[1]), field(compound[2])]
          return new Collection(this, `${a} = ? AND ${b} ${lower} ? AND ${b} ${upper} ?`, [lo[0], lo[1], hi[1]], [b, 'k'])
        }
        const f = field(index)
        return new Collection(this, `${f} ${lower} ? AND ${f} ${upper} ?`, [lo, hi], [f, 'k'])
      },
    }
  }
}

let depth = 0
export const db = {
  ...(Object.fromEntries([...AUTO.map((n) => [n, new Table(n, true)]), ...KEYED.map((n) => [n, new Table(n, false)])]) as Record<(typeof AUTO)[number] | (typeof KEYED)[number], Table>),
  /** เซิร์ฟเวอร์ประมวลผลทีละคำขอ จึงใช้ transaction ซ้อนแบบนับชั้นได้ */
  async transaction<T>(...args: any[]): Promise<T> {
    const fn = args.at(-1) as () => Promise<T>
    if (depth === 0) sql.exec('BEGIN IMMEDIATE')
    depth++
    try {
      const result = await fn()
      if (--depth === 0) sql.exec('COMMIT')
      return result
    } catch (e) {
      if (--depth === 0) sql.exec('ROLLBACK')
      throw e
    }
  },
}

export function openDatabase(file: string) {
  sql = new DatabaseSync(file)
  sql.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;')
  for (const n of AUTO) sql.exec(`CREATE TABLE IF NOT EXISTS ${n} (k INTEGER PRIMARY KEY AUTOINCREMENT, v TEXT NOT NULL)`)
  for (const n of KEYED) sql.exec(`CREATE TABLE IF NOT EXISTS ${n} (k TEXT PRIMARY KEY, v TEXT NOT NULL)`)
  sql.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS sales_no ON sales (json_extract(v, '$.receiptNo'));
    CREATE INDEX IF NOT EXISTS sales_at ON sales (json_extract(v, '$.createdAt'));
    CREATE INDEX IF NOT EXISTS moves_at ON stockMovements (json_extract(v, '$.createdAt'));
    CREATE INDEX IF NOT EXISTS moves_product ON stockMovements (json_extract(v, '$.productId'), json_extract(v, '$.createdAt'));
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, role TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, userId INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS requests (rid TEXT PRIMARY KEY, saleId INTEGER NOT NULL, userId INTEGER NOT NULL);
  `)
  return sql
}
