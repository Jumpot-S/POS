import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

const raw = process.env.BASE_PATH || '/'
const base = raw.endsWith('/') ? raw : `${raw}/`

const src = (p: string) => fileURLToPath(new URL(`./src/${p}`, import.meta.url))

export default defineConfig(({ mode }) => ({
  base,
  // โหมด LAN: สลับชั้นข้อมูลให้เรียกเครื่องกลางแทน IndexedDB
  resolve: {
    alias: mode === 'lan' ? [
      { find: /^dexie-react-hooks$/, replacement: src('lan/liveQuery.ts') },
      { find: /^(?:\.\/|\.\.\/)+services\/(db|products|sales|stock|reports|settings|backup|seed|excel)$/, replacement: `${src('lan/api')}/$1.ts` },
      { find: /^\.\/pages\/Users$/, replacement: src('lan/Users.tsx') },
      { find: /^\.\/Root$/, replacement: src('lan/Gate.tsx') },
    ] : [],
  },
  build: { outDir: mode === 'lan' ? 'dist-lan/app' : 'dist' },
  define: { __APP_VERSION__: JSON.stringify(`${pkg.version} (${new Date().toISOString().slice(0, 10)})`) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'logo.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'ร้านของชำ POS',
        short_name: 'POS',
        description: 'ระบบขายหน้าร้านและสต็อกสำหรับร้านของชำ',
        lang: 'th',
        display: 'standalone',
        theme_color: '#1d4ed8',
        background_color: '#f1f5f9',
        start_url: base,
        scope: base,
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest}'],
        navigateFallbackDenylist: [/^\/api\//],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
}))
