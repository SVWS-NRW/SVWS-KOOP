import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import http from 'node:http'
import https from 'node:https'
import type { ServerResponse } from 'node:http'

// Der SVWS-Server liefert unter /app/ keine ES-Module aus, deshalb klassisches Script-Tag
function removeModuleType(): Plugin {
  return {
    name: 'remove-module-type',
    apply: 'build',
    transformIndexHtml(html) {
      return html
        .replace(/<script type="module"/g, '<script defer')
        .replace(/ crossorigin/g, '')
    },
  }
}

// Entwicklungs-Proxy: leitet /svws-proxy/* an den Server aus dem Header X-Proxy-Target weiter (umgeht CORS im Dev-Server)
function dynamicProxy(): Plugin {
  return {
    name: 'dynamic-proxy',
    configureServer(server) {
      server.middlewares.use('/svws-proxy', (req, res, next) => {
        const targetBase = req.headers['x-proxy-target'] as string | undefined
        if (!targetBase) return next()

        const targetUrl = new URL(req.url ?? '/', targetBase)
        const headers: Record<string, string | string[]> = {}
        for (const [k, v] of Object.entries(req.headers)) {
          if (k === 'x-proxy-target' || k === 'host') continue
          if (v !== undefined) headers[k] = v as string | string[]
        }
        headers['host'] = targetUrl.host

        const options = {
          hostname: targetUrl.hostname,
          port: targetUrl.port || (targetUrl.protocol === 'https:' ? '443' : '80'),
          path: targetUrl.pathname + targetUrl.search,
          method: req.method,
          headers,
          rejectUnauthorized: false,
        }

        const transport = targetUrl.protocol === 'https:' ? https : http
        const proxyReq = transport.request(options, (proxyRes) => {
          res.writeHead(proxyRes.statusCode!, proxyRes.headers as Record<string, string | string[]>)
          proxyRes.pipe(res)
        })
        proxyReq.on('error', () => { res.writeHead(502); res.end('Proxy error') })
        req.pipe(proxyReq)
      })
    },
  }
}

// Entwicklungs-Proxy: POST /api/svws/schemas {baseUrl, trustSelfSigned} lädt /config/db/schemata des Servers (ohne Anmeldung)
function schemaListProxy(): Plugin {
  const timeoutMs = 8000
  const sendJson = (res: ServerResponse, status: number, payload: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(payload))
  }

  return {
    name: 'schema-list-proxy',
    configureServer(server) {
      server.middlewares.use('/api/svws/schemas', (req, res) => {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Nur POST wird unterstützt.' })
          return
        }

        const chunks: Buffer[] = []
        req.on('data', chunk => chunks.push(Buffer.from(chunk)))
        req.on('error', () => sendJson(res, 400, { error: 'Ungültiger Body.' }))
        req.on('end', () => {
          let target: URL
          let trustSelfSigned: boolean
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { baseUrl?: unknown, trustSelfSigned?: unknown }
            if (typeof body.baseUrl !== 'string' || !body.baseUrl.trim()) throw new Error('baseUrl')
            const base = body.baseUrl.trim().replace(/\/+$/, '')
            target = new URL(`${/^https?:\/\//i.test(base) ? base : `https://${base}`}/config/db/schemata`)
            if (target.protocol !== 'http:' && target.protocol !== 'https:') throw new Error('protocol')
            trustSelfSigned = body.trustSelfSigned === true
          } catch {
            sendJson(res, 400, { error: 'Ungültige Parameter.' })
            return
          }

          const isHttps = target.protocol === 'https:'
          const upstreamReq = (isHttps ? https : http).request({
            hostname: target.hostname,
            port: target.port || (isHttps ? 443 : 80),
            path: target.pathname + target.search,
            method: 'GET',
            headers: { Accept: 'application/json' },
            rejectUnauthorized: isHttps ? !trustSelfSigned : undefined,
            timeout: timeoutMs,
          }, (upstream) => {
            const parts: Buffer[] = []
            upstream.on('data', part => parts.push(Buffer.from(part)))
            upstream.on('end', () => {
              const status = upstream.statusCode ?? 502
              if (status >= 200 && status < 300) {
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
                res.end(Buffer.concat(parts))
              } else {
                sendJson(res, status === 404 || status === 405 ? 502 : status, { error: `Schema-Liste nicht verfügbar (${status}).` })
              }
            })
          })
          upstreamReq.on('timeout', () => upstreamReq.destroy(new Error('Zeitüberschreitung')))
          upstreamReq.on('error', error => sendJson(res, 502, { error: error.message }))
          upstreamReq.end()
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [vue(), removeModuleType(), dynamicProxy(), schemaListProxy()],
  base: './',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    rollupOptions: {
      output: {
        format: 'iife',
      },
    },
  },
  test: {
    environment: 'node',
  },
})
