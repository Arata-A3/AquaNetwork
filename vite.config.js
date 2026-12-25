import { readFileSync, writeFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// バージョンは public/version.json の 1 か所で管理する
const APP_VERSION = JSON.parse(readFileSync(new URL('./public/version.json', import.meta.url), 'utf8')).version

// public に置くファイルのうち、オフライン用に最初から保存しておくもの
const PUBLIC_CORE = ['icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'manifest.webmanifest', 'version.json', 'version-history.js']

// ビルドでできたファイルの一覧を書き込んで sw.js を作る
function serviceWorker() {
  return {
    name: 'aquanetwork-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = ['./', ...PUBLIC_CORE, ...Object.keys(bundle).filter(f => /\.(js|css)$/.test(f))]
      const source = readFileSync(new URL('./build/sw.template.js', import.meta.url), 'utf8')
        .replace('__APP_VERSION__', APP_VERSION)
        .replace('__PRECACHE__', JSON.stringify(files))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
    // manifest のアイコンにも版を付け、アイコンを変えたときに取り直させる
    writeBundle(options) {
      const file = `${options.dir}/manifest.webmanifest`
      const manifest = JSON.parse(readFileSync(file, 'utf8'))
      manifest.icons = manifest.icons.map(icon => ({ ...icon, src: `${icon.src.split('?')[0]}?v=${APP_VERSION}` }))
      writeFileSync(file, `${JSON.stringify(manifest, null, 2)}
`)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages（/AquaNetwork/）でも手元でも動くよう、相対パスにする
  base: './',
  plugins: [
    react(),
    serviceWorker(),
    {
      name: 'app-version-in-html',
      transformIndexHtml: html => html.replaceAll('__APP_VERSION__', APP_VERSION),
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
})
