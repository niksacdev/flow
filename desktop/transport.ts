// Intercept the editor origin inside Electron. Never open a web server, resolve
// a renderer-supplied path on disk, or pass arbitrary URLs to a native client.
import { readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
export const origin = 'http://127.0.0.1:4173'
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
}

export function editorAssets(dist: string) {
  const files = new Map<string, { body: Buffer<ArrayBuffer>; mime: string }>()
  for (const dir of ['', 'assets/']) {
    for (const item of readdirSync(join(dist, dir), { withFileTypes: true })) {
      const mime = types[extname(item.name)]
      if (!mime || !item.isFile() || !/^[A-Za-z0-9_-][A-Za-z0-9_.-]+$/.test(item.name)) continue
      files.set('/' + dir + item.name, { body: readFileSync(join(dist, dir, item.name)), mime })
    }
  }
  return (path: string) => {
    const entry = files.get(path === '/' ? '/index.html' : path)
    if (!entry) return new Response(null, { status: 404 })
    return new Response(entry.body, {
      headers: {
        'Content-Type': entry.mime,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
        'X-Frame-Options': 'DENY',
      },
    })
  }
}

const cors = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, MCP-Protocol-Version, Mcp-Method, Mcp-Name',
  'Cache-Control': 'no-store',
}

export function transport(
  assets: ReturnType<typeof editorAssets>,
  credential: (port: number) => string | undefined,
  request: typeof fetch = fetch,
) {
  return async (req: Request): Promise<Response> => {
    const deny = () => new Response(null, { status: 403 })
    const url = new URL(req.url)
    if (
      url.protocol !== 'http:' ||
      url.hostname !== '127.0.0.1' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return deny()
    if (url.origin === origin) return req.method === 'GET' ? assets(url.pathname) : deny()
    const port = Number(url.port)
    if (port < 1024 || (req.headers.has('origin') && req.headers.get('origin') !== origin))
      return deny()
    const managed = port === 8080 || port === 8087
    const api =
      url.pathname === '/v1/models'
        ? 'GET'
        : ['/v1/chat/completions', '/v1/systemone'].includes(url.pathname)
          ? 'POST'
          : undefined
    const plugin = !managed && /^\/(?:[a-zA-Z0-9_-]+\/)*mcp\/?$/.test(url.pathname)
    if (!api && !plugin) return deny()
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (req.method !== (plugin ? 'POST' : api)) return deny()
    const headers = new Headers()
    if (req.method === 'POST') headers.set('Content-Type', 'application/json')
    if (managed) {
      const key = credential(port)
      if (!key) return new Response(null, { status: 503, headers: cors })
      headers.set('Authorization', 'Bearer ' + key)
    }
    if (plugin) {
      if (
        req.headers.get('Mcp-Method') !== 'tools/call' ||
        !['vault_get_document_map', 'vault_read'].includes(req.headers.get('Mcp-Name') || '') ||
        !req.headers.has('Authorization')
      )
        return deny()
      for (const name of [
        'Authorization',
        'MCP-Protocol-Version',
        'Mcp-Method',
        'Mcp-Name',
        'Accept',
      ]) {
        const value = req.headers.get(name)
        if (value) headers.set(name, value)
      }
    }
    try {
      // Node streams each response directly to Chromium. Never follow redirects
      // or relay upstream cookies, credentials and other response metadata.
      const options: RequestInit & { duplex: 'half' } = {
        method: req.method,
        headers,
        body: req.body,
        duplex: 'half',
        signal: req.signal,
        redirect: 'error',
        credentials: 'omit',
      }
      const res = await request(url, options)
      const mime = res.headers.get('content-type') || ''
      if (!/^(application\/json|text\/event-stream)\b/i.test(mime)) {
        await res.body?.cancel()
        return new Response(null, { status: res.ok ? 502 : res.status, headers: cors })
      }
      return new Response(res.body, {
        status: res.status,
        headers: { ...cors, 'Content-Type': mime, 'X-Content-Type-Options': 'nosniff' },
      })
    } catch {
      return new Response(null, { status: 502, headers: cors })
    }
  }
}
