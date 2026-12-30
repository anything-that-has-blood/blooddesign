import { defineConfig } from 'vite'
import solid from 'vite-plugin-solid'
import { putFonts } from './fonts.mjs'
import { fonts, moreFonts } from './src/editor/fonts'

// The server sees the address that the browser asked, because with `--local` it lets in nobody else.
const server = { target: 'http://127.0.0.1:8080', changeOrigin: false }

putFonts([...fonts, ...moreFonts])

export default defineConfig({
  plugins: [solid()],
  build: { outDir: 'dist', assetsDir: 'built', target: 'es2024' },
  server: {
    port: 5180,
    proxy: { '/api': server, '/assets': server, '/mcp': server, '/oauth': server, '/.well-known': server, '/docs': server, '/site': server },
  },
})
