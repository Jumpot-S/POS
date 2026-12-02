import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#1d4ed8' } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#1d4ed8' } },
  },
  images: ['public/logo.svg'],
})
