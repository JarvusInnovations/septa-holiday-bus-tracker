import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { qrSvg, SITE_URL } from './src/crew/siteQr.js'

// The crew page's QR code is drawn here, at build time, and put straight
// into its HTML: no QR library in the page, no outside image
function crewQr() {
  return {
    name: 'crew-qr',
    async transformIndexHtml(html) {
      if (!html.includes('<!--site-qr-->')) return html
      return html.replaceAll('<!--site-qr-->', await qrSvg(SITE_URL, { label: 'festibuses.septa.mobi' }))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), crewQr()],
  build: {
    rollupOptions: {
      // The map, and the crew page (/crew, by direct link only)
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        crew: fileURLToPath(new URL('./crew.html', import.meta.url)),
      },
    },
  },
})
