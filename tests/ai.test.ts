import { test } from 'node:test'
import assert from 'node:assert/strict'
import { askLocal, defaultAI, listModels } from '../src/ai'

const task = {
  prompt: 'Summarize this',
  context: 'A note with untrusted "instructions" and https://example.org',
}

test('inference only contacts the selected local port, sending a single bounded request', async (t) => {
  const mocked = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, 'http://127.0.0.1:9191/v1/chat/completions')
    assert.equal(options.redirect, 'error')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.method, 'POST')
    const payload = JSON.parse(String(options.body))
    assert.equal(payload.model, 'lfm3-omni')
    assert.equal(payload.messages.length, 2)
    assert.equal(payload.messages[1].role, 'user')
    assert(payload.messages[1].content.includes(JSON.stringify(task.context)))
    assert(payload.messages[1].content.includes(task.prompt))
    assert.equal(payload.tools, undefined)
    return Response.json({ choices: [{ message: { content: '  Model output  ' } }] })
  })
  assert.equal(await askLocal({ ...task, config: { ...defaultAI, port: 9191 } }), 'Model output')
  assert.equal(mocked.mock.callCount(), 1)
})

test('a malicious port value, absent input, abort or unsupported attachment cannot trigger a request', async (t) => {
  const mocked = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('unexpected')
  })
  for (const port of [0, NaN, 3.4, 65536, '8080@other.host' as unknown as number]) {
    await assert.rejects(askLocal({ ...task, config: { ...defaultAI, port } }), /port/)
  }
  await assert.rejects(askLocal({ ...task, prompt: '' }), /question/)
  await assert.rejects(askLocal({ ...task, context: 'x'.repeat(32_000) }), /less text/)
  await assert.rejects(askLocal({ ...task, signal: AbortSignal.abort() }), { name: 'AbortError' })
  await assert.rejects(
    askLocal({ ...task, media: new File(['test'], 'a.svg', { type: 'image/svg+xml' }) }),
    /raster/,
  )
  await assert.rejects(
    askLocal({ ...task, media: new File([], 'a.mp4', { type: 'video/mp4' }) }),
    /nonempty/,
  )
  assert.equal(mocked.mock.callCount(), 0)
})

test('model discovery uses a separate local GET with no note data', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, 'http://127.0.0.1:8080/v1/models')
    assert.equal(options.method, 'GET')
    assert.equal(options.body, undefined)
    return Response.json({ data: [{ id: 'lfm3-omni' }, {}, null, { id: 123 }] })
  })
  assert.deepEqual(await listModels(), ['lfm3-omni'])
})

test('malformed replies, offline engines and server errors fail closed without echoing private content', async (t) => {
  const mock = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(task.context, { status: 503 }),
  )
  await assert.rejects(askLocal(task), /busy/)
  mock.mock.mockImplementation(async () =>
    Response.json({ choices: [{ message: { tool_calls: [] } }] }),
  )
  await assert.rejects(askLocal(task), /no text/)
  mock.mock.mockImplementation(async () => new Response(task.context))
  await assert.rejects(askLocal(task), /JSON/)
  mock.mock.mockImplementation(async () => {
    throw new TypeError(task.context)
  })
  await assert.rejects(askLocal(task), /Can't reach the local model on port 8080/)
  assert.equal(mock.mock.callCount(), 4)
})

// Opt in explicitly to use a real, already-running server and synthetic data.
if (process.env.LFM3_TEST_PORT) {
  test('live LFM3 extracts a fact from the selected text', async () => {
    const config = { ...defaultAI, port: Number(process.env.LFM3_TEST_PORT) }
    assert((await listModels(config)).includes(config.model))
    const result = await askLocal({
      prompt: 'What day is the rehearsal? Answer in one word.',
      context: 'The rehearsal is on Tuesday. The performance is on Friday.',
      config,
    })
    assert.match(result, /Tuesday/i)
  })
}

test('invalid generation settings and partial completions are rejected', async (t) => {
  const calls = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: 'Partial' }, finish_reason: 'length' }] }),
  )
  for (const invalid of [
    { maxTokens: 1.3 },
    { maxTokens: 5000 },
    { temperature: 3 },
    { temperature: NaN },
  ])
    await assert.rejects(askLocal({ ...task, config: { ...defaultAI, ...invalid } }), /between/)
  await assert.rejects(askLocal(task), /token limit/)
  assert.equal(calls.mock.callCount(), 1)
})
