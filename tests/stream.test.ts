import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runAgent } from '../src/agent'
import { askLocal, defaultAI } from '../src/ai'
import { budgets } from '../src/latency'

const input = { prompt: 'Draft two lines.', context: 'A quiet morning.' }
const encode = (s: string) => new TextEncoder().encode(s)
const event = (body: unknown) => 'data: ' + JSON.stringify(body) + '\r\n\r\n'
const delta = (content: unknown, finish_reason: string | null = null) =>
  event({ choices: [{ index: 0, delta: { content }, finish_reason }] })
const done = 'data: [DONE]\n\n'
const headers = { 'Content-Type': 'text/event-stream; charset=utf-8' }

test('live cumulative previews precede completion, hold across UTF-8 and CRLF splits, and keep final metrics', async (t) => {
  let now = 3
  t.mock.method(performance, 'now', () => now)
  let writer!: ReadableStreamDefaultController<Uint8Array>
  const cancel = t.mock.fn()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      writer = controller
    },
    cancel,
  })
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/models')) {
      now += 80
      return Response.json({ data: [{ id: defaultAI.model }] })
    }
    assert.equal(url, 'http://127.0.0.1:8080/v1/chat/completions')
    const req = JSON.parse(String(options.body))
    assert.equal(req.stream, true)
    assert.equal(req.tools, undefined)
    assert.deepEqual(req.stream_options, { include_usage: true })
    now += 57
    return new Response(body, { headers })
  })
  const previews: string[] = []
  const result = runAgent({
    ...input,
    verifyRoute: true,
    budget: 'draft',
    onText(text) {
      previews.push(text)
      // The producer only releases the tail once the preview has arrived.
      if (previews.length === 1) {
        now += 115
        writer.enqueue(
          encode(
            delta('\nMorning') +
              delta('', 'stop') +
              event({
                choices: [],
                usage: { prompt_tokens: 22, completion_tokens: 9, total_tokens: 31 },
                timings: { prompt_ms: 10.5, predicted_ms: 80, predicted_per_second: 90 },
              }) +
              done,
          ),
        )
      }
    },
  })
  const start =
    ': keep-alive\r\n\r\n' +
    'event: message\r\n' +
    'data: {"choices":[\r\n' +
    'data: {"delta":{"role":"assistant","reasoning_content":"hidden"}}]}\r\n\r\n' +
    delta(' ') +
    delta('Café 🌿')
  for (const byte of encode(start)) writer.enqueue(Uint8Array.of(byte))
  const {
    answer,
    steps: [step],
  } = await result
  assert.equal(answer, 'Café 🌿\nMorning')
  assert.deepEqual(previews, [' Café 🌿', ' Café 🌿\nMorning'])
  assert.deepEqual(step, {
    index: 1,
    model: defaultAI.model,
    elapsedMs: 172,
    firstTextMs: 137,
    promptTokens: 22,
    completionTokens: 9,
    totalTokens: 31,
    promptMs: 10.5,
    generationMs: 80,
    tokensPerSecond: 90,
    finishReason: 'stop',
    tools: [],
  })
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(cancel.mock.callCount(), 1)
  assert(!body.locked)
})

test('askLocal accepts a terminal marker or clean EOF after an explicit finish', async (t) => {
  const responses = [delta('First') + done, delta('Next', 'stop').trimEnd()]
  t.mock.method(globalThis, 'fetch', async () => new Response(responses.shift(), { headers }))
  const previews: string[] = []
  const request = { ...input, onText: (text: string) => previews.push(text) }
  assert.equal(await askLocal(request), 'First')
  assert.equal(await askLocal(request), 'Next')
  assert.deepEqual(previews, ['First', 'Next'])
})

test('compatible JSON-only responses stay single-shot, and tool-enabled loops never request streaming', async (t) => {
  const requests: Record<string, unknown>[] = []
  const onText = t.mock.fn()
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)))
    if (requests.length === 2) {
      const call = {
        id: 'tasks',
        type: 'function',
        function: { name: 'list_tasks', arguments: '{}' },
      }
      return Response.json({
        choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [call] } }],
      })
    }
    return Response.json({ choices: [{ message: { content: 'Complete' } }] })
  })
  for (const tools of [false, true]) {
    const result = await runAgent({ ...input, config: { ...defaultAI, tools }, onText })
    assert.equal(result.answer, 'Complete')
    assert.equal(result.steps[0].firstTextMs, undefined)
  }
  assert.deepEqual(
    requests.map((r) => r.stream),
    [true, false, false],
  )
  assert.equal(requests[1].stream_options, undefined)
  assert(Array.isArray(requests[1].tools))
  assert.equal(requests[2].stream_options, undefined)
  assert.equal(onText.mock.callCount(), 0)
})

test('no invalid stream or token-limited partial becomes a final answer, leaks server errors or triggers a retry', async (t) => {
  const bad = [
    delta('unfinished'),
    delta('ok', 'stop') + 'data: {"choices":',
    delta('ok', 'stop') + delta('surprise') + done,
    'data: private\n\n',
    event({ error: { message: 'private' } }),
    'event: error\n' + delta('unexpected') + done,
    delta('preview') +
      event({ choices: [{ message: { content: 'private' }, finish_reason: 'stop' }] }) +
      done,
    event({ choices: [] }) + done,
    delta({ private: true }) + done,
    new Uint8Array([0xff]),
    'x'.repeat(1_048_577),
  ]
  let payload: string | Uint8Array<ArrayBuffer> = ''
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(payload, { headers }))
  const request = { ...input, onText: () => {} }
  for (payload of bad) {
    await assert.rejects(askLocal(request), {
      message: 'The local model sent an invalid or incomplete text stream.',
    })
  }
  payload = delta('truncated', 'length') + done
  await assert.rejects(askLocal(request), /token limit/)
  assert.equal(fetch.mock.callCount(), bad.length + 1)
})

test('refuse unexpected tool and role deltas before displaying their contents', async (t) => {
  const onText = t.mock.fn()
  const invalid = [
    { role: 'tool' },
    { function_call: { name: 'search_text' } },
    { tool_calls: [{ function: { arguments: 'private' } }] },
  ].map((extra) => event({ choices: [{ delta: { content: 'private', ...extra } }] }))
  invalid.push(delta('<to') + delta('ol_call>private'))
  let payload = ''
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(payload + done, { headers }),
  )
  for (payload of invalid)
    await assert.rejects(runAgent({ ...input, onText }), /invalid or incomplete/)
  assert.equal(onText.mock.callCount(), 0)
  assert.equal(fetch.mock.callCount(), invalid.length)
})

test('a hanging reader that ignores the fetch signal releases on cancellation', async (t) => {
  const stop = new AbortController()
  const cancel = t.mock.fn()
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(encode(delta('Preview')))
    },
    cancel,
  })
  t.mock.method(globalThis, 'fetch', async () => new Response(body, { headers }))
  const result = runAgent({
    ...input,
    signal: stop.signal,
    onText() {
      queueMicrotask(() => stop.abort())
    },
  })
  await assert.rejects(result, { name: 'AbortError' })
  assert.equal(cancel.mock.callCount(), 1)
  assert(!body.locked)
})

test('check the original monotonic deadline between two events in the same read', async (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(delta('First') + delta(' late') + done, { headers }),
  )
  const previews: string[] = []
  await assert.rejects(
    runAgent({
      ...input,
      budget: 'draft',
      onText(text) {
        previews.push(text)
        now = budgets.draft
      },
    }),
    { name: 'BudgetExceeded', budget: 'draft' },
  )
  assert.deepEqual(previews, ['First'])
})
