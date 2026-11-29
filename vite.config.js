import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// バージョンは public/version.json の 1 か所で管理する
const APP_VERSION = JSON.parse(readFileSync(new URL('./public/version.json', import.meta.url), 'utf8')).version

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'app-version-in-html',
      transformIndexHtml: html => html.replaceAll('__APP_VERSION__', APP_VERSION),
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
})
