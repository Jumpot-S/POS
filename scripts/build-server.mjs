import { build } from 'esbuild'
import { resolve } from 'node:path'

await build({
  entryPoints: ['server/index.ts'],
  outfile: 'dist-lan/server.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // ให้ services ใช้ฐานข้อมูล SQLite แทน Dexie
  plugins: [{ name: 'sqlite-db', setup(b) { b.onResolve({ filter: /^\.\/db$/ }, () => ({ path: resolve('server/db.ts') })) } }],
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: 'warning',
})
