import { defineConfig } from '@vite-pwa/assets-generator/config'

// Ikona ma pełne tło, więc żaden wariant nie potrzebuje marginesu.
export default defineConfig({
  preset: {
    transparent: { sizes: [64, 192, 512], favicons: [[48, 'favicon.ico']], padding: 0 },
    maskable: { sizes: [512], padding: 0 },
    apple: { sizes: [180], padding: 0 },
  },
  images: ['public/icon.svg'],
})
