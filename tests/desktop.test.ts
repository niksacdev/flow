import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { Setup } from '../desktop/setup.ts'
import { transport, origin } from '../desktop/transport.ts'
import type { DesktopState } from '../src/desktop.ts'

function environment(t: TestContext) {
  const profile = mkdtempSync(join(tmpdir(), 'flow-setup-'))
  t.after(() => rmSync(profile, { recursive: true, force: true }))
  const states: DesktopState[] = []
  return {
    profile,
    binary: 'fake',
    directory: join(profile, 'Models'),
    publish: (s: DesktopState) => states.push(s),
    states,
  }
}

test('only an explicit choice allows downloading, relaunch rechecks offline with fresh credentials', async (t) => {
  const opts = environment(t)
  const attempts: boolean[] = []
  let stopped = 0
  const start = () =>
    new Setup({
      ...opts,
      ensure: async (_, mode, { offline }) => {
        assert.equal(mode, 'ensemble')
        attempts.push(offline)
      },
      launch: async () => async () => {
        stopped++
      },
    })
  const first = start()
  first.restore()
  assert.equal(first.state.stage, 'choose')
  assert.deepEqual(attempts, [])
  first.choose('ensemble')
  assert.equal(first.credential(8080), undefined)
  await setImmediate()
  const key = first.credential(8080)
  assert(key)
  assert.equal(first.credential(8087), key)
  assert.equal(first.credential(27123), undefined)
  assert(!JSON.stringify(opts.states).includes(key))
  await first.shutdown()
  assert.equal(stopped, 1)
  const next = start()
  next.restore()
  await setImmediate()
  assert.equal(next.state.stage, 'ready')
  assert.notEqual(next.credential(8080), key)
  next.choose('off')
  assert.equal(next.credential(8080), undefined)
  await setImmediate()
  await next.shutdown()
  const last = start()
  last.restore()
  assert.equal(last.state.stage, 'off')
  await last.shutdown()
  assert.deepEqual(attempts, [false, true])
  assert.equal(stopped, 2)
})

test('late model progress and completion cannot start a cancelled install', async (t) => {
  const opts = environment(t)
  let resolve = () => {}
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  const start = t.mock.fn(async () => async () => {})
  const job = new Setup({
    ...opts,
    launch: start,
    ensure: async (_, __, { onProgress }) => {
      await promise
      onProgress({ stage: 'verifying', completed: 3, total: 3, file: 'fixture' })
    },
  })
  job.choose('omni')
  await setImmediate()
  job.cancel()
  resolve()
  await setImmediate()
  assert.deepEqual(
    opts.states.map((s) => s.stage),
    ['checking', 'choose'],
  )
  assert.equal(start.mock.callCount(), 0)
  await job.shutdown()
})

test('invalid mode and failed verification cannot grant model access or trigger a download on restart', async (t) => {
  const opts = environment(t)
  const unavailable = new Setup({
    ...opts,
    ensure: async () => {
      throw Error('Incomplete file')
    },
  })
  writeFileSync(join(opts.profile, 'local-ai-mode'), 'other')
  unavailable.restore()
  assert.equal(unavailable.state.stage, 'choose')
  unavailable.choose('omni')
  await setImmediate()
  assert.equal(unavailable.state.error, 'Incomplete file')
  assert(!unavailable.credential(8080))
  await unavailable.shutdown()
  const next = new Setup(opts)
  next.restore()
  assert.equal(next.state.stage, 'choose')
  await next.shutdown()
})

test('an exited process revokes the managed session', async (t) => {
  const opts = environment(t)
  let crash = () => {}
  const setup = new Setup({
    ...opts,
    ensure: async () => {},
    launch: async ({ onExit }) => {
      crash = onExit
      return async () => {}
    },
  })
  setup.choose('omni')
  await setImmediate()
  assert(setup.credential(8080))
  assert(!setup.credential(8087))
  crash()
  assert(!setup.credential(8080))
  assert.equal(setup.state.stage, 'error')
  await setup.shutdown()
})

test('desktop transport limits URLs, protects credentials and relays the model stream', async () => {
  const calls: string[] = []
  let ready = false
  const send = transport(
    () => new Response('editor'),
    () => (ready ? 'session' : undefined),
    async (url, options) => {
      assert.equal(options?.redirect, 'error')
      assert.equal(options?.credentials, 'omit')
      const request = new Request(url, options)
      const auth = request.headers.get('authorization')
      calls.push(request.url)
      assert.equal(auth, request.url.includes(':8080/') ? 'Bearer session' : null)
      return new Response('data: [DONE]', {
        headers: { 'Content-Type': 'text/event-stream', 'Set-Cookie': 'test' },
      })
    },
  )
  const query = (path: string, method = 'GET') => send(new Request(path, { method }))
  assert.equal(await (await query(origin + '/')).text(), 'editor')
  for (const url of [
    'http://example.org/v1/models',
    'http://127.0.0.1:8080/debug',
    'http://127.0.0.1:8087/mcp/',
    'http://127.0.0.1:8888/v1/models?x',
    'http://127.0.0.1:81/v1/models',
  ]) {
    assert.equal((await query(url)).status, 403)
  }
  assert.equal((await query('http://127.0.0.1:8080/v1/models')).status, 503)
  assert.deepEqual(calls, [])
  ready = true
  for (const port of [8080, 18432]) {
    const res = await query('http://127.0.0.1:' + port + '/v1/chat/completions', 'POST')
    assert.equal(await res.text(), 'data: [DONE]')
    assert(!res.headers.has('Set-Cookie'))
  }
  assert.equal(calls.length, 2)
})

test('desktop only forwards supported Obsidian read headers to the configured plugin', async () => {
  const url = 'http://127.0.0.1:27123/mcp/'
  let calls = 0
  const send = transport(
    () => new Response(),
    () => undefined,
    async (input, init) => {
      const req = new Request(input, init)
      calls++
      assert.equal(req.headers.get('Mcp-Method'), 'tools/call')
      assert.equal(req.headers.get('Mcp-Name'), 'vault_read')
      assert.equal(req.headers.get('Authorization'), 'Bearer fixture')
      assert.equal(req.headers.get('Mcp-Protocol-Version'), '2026-07-28')
      assert(!req.headers.has('X-Unrelated'))
      return Response.json({ ok: true })
    },
  )
  const read = (tool: string) =>
    send(
      new Request(url, {
        method: 'POST',
        headers: {
          'Mcp-Method': 'tools/call',
          'Mcp-Name': tool,
          Authorization: 'Bearer fixture',
          'Mcp-Protocol-Version': '2026-07-28',
          'X-Unrelated': 'private',
        },
      }),
    )
  const setup = await send(new Request(url, { method: 'OPTIONS' }))
  assert.match(setup.headers.get('Access-Control-Allow-Headers') || '', /Mcp-Method, Mcp-Name/)
  assert.equal((await read('vault_delete')).status, 403)
  assert.equal((await read('vault_read')).status, 200)
  assert.equal(calls, 1)
})
