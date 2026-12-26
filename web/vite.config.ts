import { defineConfig } from 'vite'
import solid from 'vite-plugin-solid'

const server = 'http://localhost:8080'

export default defineConfig({
  plugins: [solid()],
  build: { assetsDir: 'built', target: 'es2024' },
  server: {
    port: 5180,
    proxy: { '/api': server, '/assets': server, '/mcp': server, '/oauth': server, '/.well-known': server },
  },
})
