import childProcess, { type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import net from 'node:net'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

type Runtime = {
  binary: string
  directory: string
  mode: 'omni' | 'ensemble'
  signal: AbortSignal
  token: string
  onExit: () => void
}

const host = '127.0.0.1'
const targets = [
  {
    alias: 'lfm3-omni',
    port: 8080,
    file: 'model.gguf',
    projector: 'mmproj.gguf',
    args: ['--reasoning', 'off', '--temp', '0', '--jinja'],
  },
  {
    alias: 'd1-2b',
    port: 8087,
    file: 'd1-2B-Q4_K_M.gguf',
    args: ['-b', '8192', '-ub', '8192', '-t', '4'],
  },
]
type Target = (typeof targets)[number]

// Reject an existing listener before any probes, even if it advertises the
// right model. Never stop a process identified only by a port or PID file.
function checkPort(port: number) {
  return new Promise<void>((resolve, reject) => {
    const server = net.createServer((socket) => socket.destroy())
    server.once('error', () =>
      reject(Error(`Port ${port} is unavailable. Close the other local server and retry.`)),
    )
    server.listen({ host, port, exclusive: true }, () => server.close(() => resolve()))
  })
}

function launch(runtime: Runtime, target: Target, tag: string) {
  const args = [
    '-m',
    join(runtime.directory, target.file),
    ...(target.projector ? ['--mmproj', join(runtime.directory, target.projector)] : []),
    ...target.args,
    '--host',
    host,
    '--port',
    String(target.port),
    '--alias',
    target.alias,
    '--tags',
    tag,
    '--offline',
    '--no-agent',
    '--no-ui',
    '--log-disable',
    '--cors-origins',
    'http://127.0.0.1:4173',
    '--parallel',
    '1',
    '--cache-ram',
    '0',
    '-c',
    '8192',
  ]
  return childProcess.spawn(runtime.binary, args, {
    // Native backend discovery must stay in the app, away from the writable cache.
    cwd: dirname(runtime.binary),
    stdio: 'ignore',
    shell: false,
    env: {
      PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
      HOME: process.env.HOME,
      TMPDIR: process.env.TMPDIR,
      LLAMA_API_KEY: runtime.token,
    },
  })
}

async function waitForModel(target: Target, token: string, tag: string, signal: AbortSignal) {
  const url = `http://${host}:${target.port}/v1/models`
  const request = (auth: boolean) =>
    fetch(url, {
      signal,
      redirect: 'manual',
      credentials: 'omit',
      cache: 'no-store',
      headers: auth ? { Authorization: 'Bearer ' + token, 'Accept-Encoding': 'identity' } : {},
    })
  // The pinned server refuses anonymous discovery when its API key is active.
  // A fresh tag distinguishes this launch from an old server with the same alias.
  for (;;) {
    signal.throwIfAborted()
    const probe = await request(false).catch(() => undefined)
    await probe?.body?.cancel()
    if (probe?.status === 401) break
    if (probe && probe.status !== 503) throw Error('Local model access was not protected.')
    await delay(200, undefined, { signal })
  }
  for (;;) {
    signal.throwIfAborted()
    const result = await request(true)
    const length = Number(result.headers.get('content-length'))
    if (
      result.status === 200 &&
      length > 0 &&
      length <= 65536 &&
      !result.headers.has('content-encoding')
    ) {
      const { data } = await result.json()
      if (
        Array.isArray(data) &&
        data.length === 1 &&
        data[0]?.id === target.alias &&
        Array.isArray(data[0].tags) &&
        data[0].tags.includes(tag)
      )
        return
    } else {
      await result.body?.cancel()
    }
    if (result.status !== 503) throw Error('Unexpected local model.')
    await delay(200, undefined, { signal })
  }
}

function supervise(child: ChildProcess, failed: () => void) {
  let closed = false
  const done = new Promise<void>((resolve) => {
    child.on('error', failed)
    child.once('close', () => {
      closed = true
      resolve()
      failed()
    })
  })
  return async () => {
    if (closed || !child.pid) return
    child.kill('SIGTERM')
    const timer = setTimeout(() => {
      if (!closed) child.kill('SIGKILL')
    }, 3000)
    try {
      await done
    } finally {
      clearTimeout(timer)
    }
  }
}

export async function startRuntime(runtime: Runtime): Promise<() => Promise<void>> {
  runtime.signal.throwIfAborted()
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(runtime.token)) throw Error('Missing local model credential.')
  const required = runtime.mode === 'ensemble' ? targets : targets.slice(0, 1)
  await Promise.all(required.map(({ port }) => checkPort(port)))

  const stopped = new AbortController()
  const timeout = AbortSignal.timeout(120_000)
  const signal = AbortSignal.any([runtime.signal, stopped.signal, timeout])
  const shutdown: (() => Promise<void>)[] = []
  let ready = false
  let stopping: Promise<void> | undefined
  function stop() {
    runtime.signal.removeEventListener('abort', stop)
    stopped.abort()
    return (stopping ??= Promise.all(shutdown.map((close) => close())).then(() => {}))
  }
  function failed() {
    if (stopped.signal.aborted) return
    void stop()
    if (ready) runtime.onExit()
  }
  runtime.signal.addEventListener('abort', stop, { once: true })
  try {
    const tag = randomUUID()
    for (const target of required) {
      signal.throwIfAborted()
      shutdown.push(supervise(launch(runtime, target, tag), failed))
    }
    await Promise.all(required.map((target) => waitForModel(target, runtime.token, tag, signal)))
    signal.throwIfAborted()
    ready = true
    return stop
  } catch {
    await stop()
    runtime.signal.throwIfAborted()
    throw Error(
      timeout.aborted
        ? 'Local models took too long to start. Retry or continue without AI.'
        : 'Could not verify the local model server. Retry or continue without AI.',
    )
  }
}
