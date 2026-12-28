import { defineConfig } from 'vite'
import solid from 'vite-plugin-solid'
import { putFonts } from './fonts.mjs'
import { fonts, moreFonts } from './src/editor/fonts'

// The server sees the address that the browser asked, because with `--local` it lets in nobody else.
const server = { target: 'http://127.0.0.1:8080', changeOrigin: false }

putFonts([...fonts, ...moreFonts])

// The mode `demo` makes the start page and the editor for a place without a server: see tools/demo.sh.
export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? '/blooddesign/' : '/',
  plugins: [solid()],
  build: { outDir: mode === 'demo' ? 'demo' : 'dist', assetsDir: 'built', target: 'es2024' },
  server: {
    port: 5180,
    proxy: { '/api': server, '/assets': server, '/mcp': server, '/oauth': server, '/.well-known': server },
  },
}))
