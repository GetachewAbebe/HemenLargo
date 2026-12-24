import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const BUILD_ID_PLACEHOLDER = '__SUKIE_BUILD_ID__'

// Content-Security-Policy for production builds only (the dev server needs inline
// scripts for hot reload). Network access is limited to this app's Supabase project.
const buildCsp = (supabaseUrl) => {
  let supabaseOrigins = 'https://*.supabase.co wss://*.supabase.co'
  try {
    const { host } = new URL(supabaseUrl)
    supabaseOrigins = `https://${host} wss://${host}`
  } catch {
    // Missing URL: fall back to any Supabase project; the CI workflow requires one anyway.
  }
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    `connect-src 'self' ${supabaseOrigins}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
}

const cspPlugin = (supabaseUrl) => ({
  name: 'sukie-csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: buildCsp(supabaseUrl) },
      injectTo: 'head-prepend',
    },
  ],
})

// Stamps dist/sw.js with a hash of this build's file names. Browsers only reinstall a
// service worker whose bytes changed, so without this a deploy would never refresh the
// offline copy and newly added code chunks would be missing offline.
const serviceWorkerVersionPlugin = () => {
  let outDir = 'dist'
  return {
    name: 'sukie-sw-version',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    writeBundle(_options, bundle) {
      const buildId = createHash('sha256').update(Object.keys(bundle).sort().join('\n')).digest('hex').slice(0, 12)
      const swPath = join(outDir, 'sw.js')
      const source = readFileSync(swPath, 'utf8')
      if (!source.includes(BUILD_ID_PLACEHOLDER)) throw new Error(`sw.js is missing ${BUILD_ID_PLACEHOLDER}`)
      writeFileSync(swPath, source.replaceAll(BUILD_ID_PLACEHOLDER, buildId))
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), cspPlugin(loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL), serviceWorkerVersionPlugin()],
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  build: {
    manifest: 'asset-manifest.json',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
          if (id.includes('node_modules/@supabase')) {
            return 'vendor-supabase';
          }
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
}))
