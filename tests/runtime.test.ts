import assert from 'node:assert/strict'
import childProcess, { type SpawnOptions } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import net from 'node:net'
import test, { type TestContext } from 'node:test'
import { startRuntime } from '../desktop/runtime.ts'

// Neither real ports nor model processes are used by these tests.
class Process extends EventEmitter {
  pid = 123
  signals: string[] = []
  stubborn = false
  kill(signal: string) {
    this.signals.push(signal)
    if (!this.stubborn || signal === 'SIGKILL') queueMicrotask(() => this.emit('close'))
  }
}

function fixture(t: TestContext) {
  const controller = new AbortController()
  const runtime = {
    binary: '/test bundle/llama-server',
    directory: '/test data/Models',
    mode: 'ensemble' as const,
    token: randomUUID(),
    signal: controller.signal,
    onExit: t.mock.fn(),
  }
  const state = { occupied: 0, stale: false, unsecured: false, abort: false }
  const ports: number[] = []
  const children: Process[] = []
  const tags = new Map<string, string>()
  t.mock.method(net, 'createServer', () => {
    const server = Object.assign(new EventEmitter(), {
      listen({ host, port }: net.ListenOptions, listening: () => void) {
        assert.equal(host, '127.0.0.1')
        ports.push(port!)
        if (state.occupied === port) server.emit('error', Error('occupied'))
        else listening()
      },
      close: (done: () => void) => done(),
    })
    return server
  })
  t.mock.method(childProcess, 'spawn', (binary: string, args: string[], options: SpawnOptions) => {
    assert.equal(binary, runtime.binary)
    assert.equal(options.cwd, '/test bundle')
    assert.equal(options.shell, false)
    assert.equal(options.stdio, 'ignore')
    assert.equal(options.env?.LLAMA_API_KEY, runtime.token)
    assert.deepEqual(Object.keys(options.env!).sort(), ['HOME', 'LLAMA_API_KEY', 'PATH', 'TMPDIR'])
    assert(!args.join(' ').includes(runtime.token))
    for (const arg of ['--offline', '--no-agent', '--no-ui', '--log-disable'])
      assert(args.includes(arg))
    const value = (key: string) => args[args.indexOf(key) + 1]
    assert.equal(value('--host'), '127.0.0.1')
    assert.equal(value('--cors-origins'), 'http://127.0.0.1:4173')
    if (value('--port') === '8080') {
      assert.equal(value('-m'), '/test data/Models/model.gguf')
      assert.equal(value('--mmproj'), '/test data/Models/mmproj.gguf')
    } else {
      assert.equal(value('-m'), '/test data/Models/d1-2B-Q4_K_M.gguf')
      assert(!args.includes('--mmproj'))
    }
    tags.set(value('--port'), value('--tags'))
    const child = new Process()
    children.push(child)
    return child
  })
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const target = new URL(url)
    assert.equal(target.hostname, '127.0.0.1')
    assert.equal(target.pathname, '/v1/models')
    assert.equal(init.redirect, 'manual')
    if (state.abort) controller.abort()
    const bearer = new Headers(init.headers).get('authorization')
    if (!bearer) return new Response(null, { status: state.unsecured ? 200 : 401 })
    assert.equal(bearer, 'Bearer ' + runtime.token)
    const id = target.port === '8080' ? 'lfm3-omni' : 'd1-2b'
    const tag = state.stale ? 'older instance' : tags.get(target.port)
    const body = JSON.stringify({ data: [{ id, tags: [tag] }] })
    return new Response(body, { headers: { 'Content-Length': String(body.length) } })
  })
  return { runtime, controller, state, ports, children, fetch }
}

test('both managed servers require authentication and stop exactly once', async (t) => {
  const { runtime, ports, children, fetch } = fixture(t)
  const stop = await startRuntime(runtime)
  assert.deepEqual(ports, [8080, 8087])
  assert.equal(fetch.mock.callCount(), 4)
  await Promise.all([stop(), stop()])
  assert.deepEqual(
    children.map((c) => c.signals),
    [['SIGTERM'], ['SIGTERM']],
  )
  assert.equal(runtime.onExit.mock.callCount(), 0)
})

test('a busy decision port prevents all launches and model contacts', async (t) => {
  const { runtime, state, children, fetch } = fixture(t)
  state.occupied = 8087
  await assert.rejects(startRuntime(runtime), /Port 8087/)
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal(children.length, 0)
})

for (const problem of ['unsecured', 'stale', 'abort'] as const) {
  test(`startup rejects ${problem} and releases both children`, async (t) => {
    const { runtime, state, children } = fixture(t)
    state[problem] = true
    await assert.rejects(startRuntime(runtime), problem === 'abort' ? /abort/i : /verify/)
    assert.deepEqual(
      children.map((c) => c.signals),
      [['SIGTERM'], ['SIGTERM']],
    )
    assert.equal(runtime.onExit.mock.callCount(), 0)
  })
}

test('failure after startup stops the other model and signals the app once', async (t) => {
  const { runtime, children } = fixture(t)
  const stop = await startRuntime(runtime)
  children[1].emit('close')
  await stop()
  assert.deepEqual(
    children.map((c) => c.signals),
    [['SIGTERM'], []],
  )
  assert.equal(runtime.onExit.mock.callCount(), 1)
})

test('cancellation after startup force-stops a stubborn child after the grace period', async (t) => {
  const { runtime, controller, ports, children } = fixture(t)
  const stop = await startRuntime({ ...runtime, mode: 'omni' })
  assert.deepEqual(ports, [8080])
  children[0].stubborn = true
  t.mock.timers.enable({ apis: ['setTimeout'] })
  controller.abort()
  t.mock.timers.tick(2999)
  assert.deepEqual(children[0].signals, ['SIGTERM'])
  t.mock.timers.tick(1)
  await stop()
  assert.deepEqual(children[0].signals, ['SIGTERM', 'SIGKILL'])
  assert.equal(runtime.onExit.mock.callCount(), 0)
})
