import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// GitHub Pages serves the site from /<repo>/; the deploy workflow sets BASE_PATH.
// Locally (dev, preview, tests) the app lives at /.
const base = process.env.BASE_PATH ?? '/'

/**
 * Content-Security-Policy of the built page (Pages cannot send headers, so a <meta>): only our own scripts run and
 * the page talks only to our API and the local game bridge, so injected code could neither run nor send the login
 * token away. Not in dev, where Vite itself needs inline scripts.
 */
function csp(mode: string): Plugin {
  const env = loadEnv(mode, import.meta.dirname, 'VITE_')
  const originOf = (url: string | undefined) => (url ? new URL(url).origin : '')
  const api = originOf(env.VITE_API_URL)
  const bridge = originOf(env.VITE_BRIDGE_URL) || 'http://127.0.0.1:47613' // BRIDGE_URL in src/game/bridge.ts
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'", // style attributes; the overlay window copies them
    "font-src 'self' data:",
    // your own avatar comes from Discord, everyone else's from our API
    `img-src 'self' data: blob: https://cdn.discordapp.com ${api}`,
    `connect-src 'self' ${api} ${bridge}`,
    "base-uri 'self'",
    "form-action 'self'",
  ].map(s => s.trim()).join('; ')
  return {
    name: 'fishdex-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
    ],
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  base,
  plugins: [react(), csp(mode)],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
}))
