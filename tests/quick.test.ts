import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { defaults, type Run } from '../src/local'
import { createQuickCache, enhanceQuick, type QuickMode } from '../src/quick'
import { modelBudget } from '../src/latency'

const enabled = { ...defaults, geek: true, quickAI: true }
const response = (content: string) =>
  Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] })

function fixture(t: TestContext, ...answers: string[]) {
  const calls: Record<string, unknown>[] = []
  const trace: Run[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'lfm3-omni' }] })
    calls.push(JSON.parse(String(init.body)))
    return response(answers.shift()!)
  })
  const ask = (mode: QuickMode, source: string) =>
    enhanceQuick(mode, source, enabled, new AbortController().signal, (r) => trace.push(r))
  return { calls, trace, ask }
}

test('quick summaries exclude hidden text and tools and leave no content in the trace', async (t) => {
  const { ask, calls, trace } = fixture(t, 'Short version.', '<tool_call>bad</tool_call>')
  const source = '---\nsecret: metadata\n---\nPersonal note\n<!-- secret -->\n~~~\nsecret\n~~~'
  assert.deepEqual(await ask('Summary', source), ['Short version.'])
  assert.equal(calls[0].max_tokens, 100)
  assert.equal(calls[0].tools, undefined)
  assert.match(JSON.stringify(calls), /Personal note/)
  assert.doesNotMatch(JSON.stringify(calls), /secret/)
  assert.doesNotMatch(JSON.stringify(trace), /Personal note|Short version/)
  assert.equal(trace.at(-1)?.budget, 'summary')
  assert.equal(trace.at(-1)?.status, 'Done')
  assert.deepEqual(await ask('Summary', source), [])
})

test('only the current Assistant can reuse a validated suggestion for the same action', async (t) => {
  const cache = createQuickCache()
  t.after(() => cache.clear())
  const { ask, trace, calls } = fixture(t, 'A short summary.', 'A different summary.')
  const input = 'Today the volunteers printed the posters.'
  const signal = new AbortController().signal
  const items = await ask('Summary', input)
  const updates = trace.length
  cache.remember('Summary', items, signal)
  items.pop()
  assert.deepEqual(cache.get('Summary'), ['A short summary.'])
  assert.equal(cache.get('Tags'), undefined)
  assert.equal(createQuickCache().get('Summary'), undefined)
  assert.equal(calls.length, 1)
  assert.equal(trace.length, updates)
  // Other clients of enhanceQuick must still perform their own model request.
  assert.deepEqual(await ask('Summary', input), ['A different summary.'])
  cache.clear()
  assert.equal(cache.get('Summary'), undefined)
})

test('empty, rejected and cancelled suggestions cannot populate a cache', async (t) => {
  const cache = createQuickCache()
  t.after(() => cache.clear())
  const { ask } = fixture(t, '[]', '["invalid tag"]')
  const job = new AbortController()
  for (let i = 0; i < 2; i++) {
    cache.remember('Tags', await ask('Tags', 'A walk in the park'), job.signal)
    assert.equal(cache.get('Tags'), undefined)
  }
  job.abort()
  cache.remember('Tags', ['park'], job.signal)
  assert.equal(cache.get('Tags'), undefined)
})

test('cached suggestions expire after a minute even if the timer is suspended', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const cache = createQuickCache()
  const signal = new AbortController().signal
  cache.remember('Summary', ['A short summary.'], signal)
  now = 59_999
  assert.deepEqual(cache.get('Summary'), ['A short summary.'])
  now++
  assert.equal(cache.get('Summary'), undefined)
  cache.remember('Tags', ['park'], signal)
  t.mock.timers.tick(60_000)
  assert.equal(cache.get('Tags'), undefined)
})

test('task candidates point to exact source text and cannot invent dates', async (t) => {
  const { ask, calls } = fixture(t, '[2,2]', '[0]', '[3]', '["Due tomorrow"]')
  const source = '# Trip\n- [x] Book hotel\n- [ ] Buy film\nPack bags\n- Return keys Friday'
  assert.deepEqual(await ask('Tasks', source), ['Return keys Friday'])
  assert.doesNotMatch(JSON.stringify(calls), /Book hotel|Buy film/)
  for (let i = 0; i < 3; i++) assert.deepEqual(await ask('Tasks', source), [])
})

test('tag suggestions must be a small JSON array of valid whole Obsidian tags', async (t) => {
  const { ask } = fixture(
    t,
    '["#Film","film","café/walks"]',
    '["a b"]',
    '["123"]',
    '["ok","bad//path"]',
    '["a","b","c","d","e"]',
  )
  assert.deepEqual(await ask('Tags', 'Out walking'), ['film', 'café/walks'])
  for (let i = 0; i < 4; i++) assert.deepEqual(await ask('Tags', 'Out walking'), [])
})

test('an event description cannot be promoted into a commitment by the model', async (t) => {
  const { ask, calls } = fixture(t, '[1]')
  const source = 'The event starts next week.\nThe team must confirm the venue.'
  assert.deepEqual(await ask('Tasks', source), ['The team must confirm the venue.'])
  assert.doesNotMatch(JSON.stringify(calls), /event starts/)
})

test('disabled, cancelled, empty and oversized inputs skip even model discovery', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Unexpected request')
  })
  const signal = new AbortController().signal
  const skip = (source: string, prefs = enabled, stop = signal) =>
    enhanceQuick('Summary', source, prefs, stop, () => assert.fail('unexpected trace'))
  await skip('Hello', { ...enabled, quickAI: false })
  await skip('Hello', enabled, AbortSignal.abort())
  await skip('<!-- hidden -->')
  const alreadyCovered = await enhanceQuick(
    'Tasks',
    'I will print the posters by Thursday.',
    enabled,
    new AbortController().signal,
    () => assert.fail('unexpected trace'),
  )
  assert.deepEqual(alreadyCovered, [])
  await skip('a'.repeat(6001))
  assert.equal(fetch.mock.calls.length, 0)
})

test('automatic enrichment verifies even the default model before sending context', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: [{ id: 'other' }] }),
  )
  const result = await enhanceQuick(
    'Summary',
    'Do not send',
    enabled,
    new AbortController().signal,
    () => {},
  )
  assert.deepEqual(result, [])
  assert.equal(fetch.mock.calls.length, 1)
  assert.equal(fetch.mock.calls[0].arguments[1]?.method, 'GET')
})

test('a requested answer preempts a quick action even if the model ignores cancellation', async (t) => {
  let finish!: (result: Response) => void
  const trace: Run[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'lfm3-omni' }] })
    return new Promise<Response>((resolve) => {
      finish = resolve
    })
  })
  const pending = enhanceQuick('Summary', 'My note.', enabled, new AbortController().signal, (r) =>
    trace.push(r),
  )
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(typeof finish, 'function')
  await modelBudget('reply', 8080, undefined, async () => 'Foreground reply')
  assert.deepEqual(await pending, [])
  finish(response('Too late'))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(trace.at(-1)?.status, 'Stopped')
  assert.equal(trace.at(-1)?.steps.length, 0)
})
