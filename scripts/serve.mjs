// A small local app server. Serve only built assets and never accept vault data.
import { createServer } from 'node:http'
import { readFileSync, existsSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, extname, sep } from 'node:path'
import { spawn } from 'node:child_process'
const root = fileURLToPath(new URL('../dist/', import.meta.url))
const host = '127.0.0.1:4173'
const ensemble = process.argv.includes('--ensemble')
const localAI = ensemble || process.argv.includes('--with-ai')
const managed = new Set()
if (!existsSync(join(root, 'index.html'))) throw Error('Run npm run build first.')
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}
const editor = createServer((req, res) => {
  if (req.headers.host !== host || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(403).end()
    return
  }
  const { url } = req
  const path = url === '/' ? '/index.html' : url
  try {
    if (!/^\/(?:assets\/)?[a-zA-Z0-9_.-]+$/.test(path)) throw Error()
    const type = contentTypes[extname(path)]
    const file = realpathSync(join(root, path))
    if (!type || !file.startsWith(realpathSync(root) + sep)) throw Error()
    const data =
      localAI && path === '/index.html'
        ? readFileSync(file, 'utf8').replace(
            '</head>',
            '<meta name="dayleaf-local-ai" content="enabled">' +
              (ensemble ? '<meta name="dayleaf-ensemble" content="enabled">' : '') +
              '</head>',
          )
        : readFileSync(file)
    res.writeHead(200, {
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
    })
    res.end(req.method === 'HEAD' ? undefined : data)
  } catch {
    res.writeHead(404).end()
  }
}).listen(4173, '127.0.0.1', () => {
  console.log(
    'Flow is ready at http://' + host + '/. Leave this window open. Press Control-C to stop.',
  )
  if (localAI) {
    startModel('Start-Flow-AI.command', 'LFM3 Omni')
    if (ensemble) startModel('Start-Flow-D1.command', 'd1')
    process.once('exit', () => signalModels('SIGTERM'))
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, shutdown)
  }
  if (process.platform === 'darwin' && process.argv.includes('--open')) openEditor()
})

function openEditor() {
  const url = 'http://' + host + '/'
  const browsers = ['Google Chrome', 'Microsoft Edge']
  function launch() {
    const browser = browsers.shift()
    if (!browser) console.log('Use Chrome or Edge to open an Obsidian folder.')
    const child = spawn(
      '/usr/bin/open',
      browser ? ['-na', browser, '--args', '--app=' + url] : [url],
      { stdio: 'ignore' },
    )
    child.once('error', () => console.error('Open ' + url + ' in Chrome or Edge.'))
    child.once('exit', (code) => {
      if (code && browser) launch()
    })
  }
  launch()
}

// Shell exec in each launcher preserves its PID. Never stop a process merely
// because it is listening on a model port.
function startModel(file, label) {
  const script = fileURLToPath(new URL('./' + file, import.meta.url))
  // Keep unrelated credentials and user-wide LLAMA_ARG_* settings out of this process.
  const { HOME, TMPDIR, LANG } = process.env
  const ai = spawn('/bin/bash', [script, '--managed'], {
    stdio: 'inherit',
    env: { HOME, TMPDIR, LANG, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' },
  })
  managed.add(ai)
  ai.on('error', () => console.error('Cannot start or stop ' + label + '. See docs/INSTALL.md.'))
  ai.once('close', () => managed.delete(ai))
  ai.on('exit', (code, signal) => {
    if (!stopping && (code || (signal && signal !== 'SIGINT')))
      console.error(label + ' is unavailable. The editor stays open. Check docs/INSTALL.md.')
  })
}

function signalModels(signal) {
  for (const child of managed) {
    if (child.exitCode === null && child.signalCode === null) child.kill(signal)
  }
}

let stopping = false
function shutdown() {
  if (stopping) return
  stopping = true
  editor.close()
  signalModels('SIGTERM')
  // Give the model servers a chance to flush and release their local resources.
  setTimeout(() => signalModels('SIGKILL'), 5000).unref()
}
