import test from 'node:test'
import assert from 'node:assert/strict'
import { budgets, modelBudget } from '../src/latency'
import { defaults, defaultDecision, type Preferences, type Run } from '../src/local'
import { writingIntent } from '../src/writingIntent'

const enabled = { ...defaults, decision: defaultDecision, quickAI: true, geek: true }
const signal = new AbortController().signal
const models = () => Response.json({ data: [{ id: defaultDecision.model }] })
const answer = (
  choice: string,
  probabilities = { note: 0.01, blog: 0.03, journal: 0.95, clarify: 0.01 },
) => Response.json({ answers: { route: { type: 'choice', choice, probabilities } } })

test('only a bounded literal sample reaches the verified decision model', async (t) => {
  const calls: string[] = []
  const trace: Run[] = []
  const state = 'I felt relieved. ' + 'a'.repeat(302)
  const text = [
    '---',
    'secret: metadata',
    '---',
    '~~~',
    'secret code',
    '~~~',
    '<!--secret-->',
    'I [[secret|felt]] [relieved](private-url). ' + 'a'.repeat(302) + '🌿private tail',
  ].join('\n')
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push(url)
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'error')
    if (url.endsWith('/models')) {
      assert.equal(init.body, undefined)
      return models()
    }
    const body = JSON.parse(String(init.body))
    assert.deepEqual(Object.keys(body).sort(), ['questions', 'state'])
    assert.equal(body.state, state)
    assert.deepEqual(Object.keys(body.questions), ['route'])
    assert.deepEqual(Object.keys(body.questions.route.criteria).sort(), [
      'blog',
      'clarify',
      'journal',
      'note',
    ])
    return answer('journal')
  })
  const result = await writingIntent(text, enabled, signal, (r) => trace.push(r))
  assert.equal(result, 'journal')
  assert.deepEqual(calls, ['http://127.0.0.1:8087/v1/models', 'http://127.0.0.1:8087/v1/systemone'])
  assert.deepEqual(
    trace.map((r) => r.status),
    ['Running', 'Done'],
  )
  assert.equal(trace[1].budget, 'intent')
  assert.equal(trace[1].feature, 'Decision')
  assert.ok(trace[1].duration >= 0)
  assert.deepEqual(trace[1].steps, [])
  assert.doesNotMatch(JSON.stringify(trace), /secret|private|relieved|journal/)
})

test('disabled, cancelled and hidden thoughts do not start discovery', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => models())
  async function skip(text: string, config: Preferences = enabled, cancellation = signal) {
    assert.equal(
      await writingIntent(text, config, cancellation, () => assert.fail('unexpected diagnostics')),
      undefined,
    )
  }
  await skip('Hello', { ...enabled, quickAI: false })
  await skip('Hello', { ...enabled, decision: null })
  await skip('Hello', { ...enabled, decision: { ...defaultDecision, port: 0 } })
  await skip('Hello', enabled, AbortSignal.abort())
  await skip('  ')
  await skip('<!-- hidden -->\n`hidden`\n%% hidden %%')
  await skip('---\ninternal: ' + 'a'.repeat(6600) + '\n---\nVisible')
  assert.equal(fetch.mock.calls.length, 0)
})

test('unverified and unsupported models cannot produce a suggestion', async (t) => {
  const calls: string[] = []
  const trace: Run[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url)
    return url.endsWith('/models') ? models() : new Response(null, { status: 404 })
  })
  const unavailable = { ...enabled, decision: { ...defaultDecision, model: 'missing' } }
  for (const config of [unavailable, enabled]) {
    assert.equal(await writingIntent('A thought', config, signal, (r) => trace.push(r)), undefined)
    assert.equal(trace.at(-1)?.status, 'Failed')
  }
  assert.equal(calls.filter((url) => url.endsWith('/systemone')).length, 1)
})

test('uncertain, inconsistent, malformed or unsupported choices abstain without leaking diagnostics', async (t) => {
  const candidates = [
    answer('clarify', { note: 0, blog: 0, journal: 0, clarify: 1 }),
    answer('blog', { note: 0.21, blog: 0.79, journal: 0, clarify: 0 }),
    answer('note', { note: 0.5, blog: 0.5, journal: 0, clarify: 0 }),
    answer('blog'),
    answer('publish'),
    Response.json({ answers: { route: { choice: 'blog' } } }),
    answer('note', { note: 0.8, blog: 0.1, journal: 0.1, clarify: 0 }),
    answer('blog', { note: 0, blog: 1, journal: 0, clarify: 0 }),
  ]
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.endsWith('/models') ? models() : candidates.shift()!,
  )
  const trace: Run[] = []
  for (const expected of [
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    'note',
    'blog',
  ]) {
    assert.equal(
      await writingIntent('A thought', { ...enabled, geek: false }, signal, (r) => trace.push(r)),
      expected,
    )
  }
  assert.equal(candidates.length, 0)
  assert.deepEqual(trace, [])
})

test('deadline includes discovery even when the transport ignores cancellation', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let finish!: (r: Response) => void
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve
      }),
  )
  const trace: Run[] = []
  const pending = writingIntent('A thought', enabled, signal, (r) => trace.push(r))
  t.mock.timers.tick(budgets.intent)
  assert.equal(await pending, undefined)
  finish(models())
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(fetch.mock.calls.length, 1)
  assert.deepEqual(
    trace.map((r) => r.status),
    ['Running', 'Timed out'],
  )
})

test('a foreground action supersedes a late format choice', async (t) => {
  let finish!: (r: Response) => void
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.endsWith('/models')
      ? models()
      : new Promise<Response>((resolve) => {
          finish = resolve
        }),
  )
  const trace: Run[] = []
  const pending = writingIntent('A thought', enabled, signal, (r) => trace.push(r))
  await new Promise((resolve) => setImmediate(resolve))
  await modelBudget('command', defaultDecision.port, undefined, async () => true)
  assert.equal(await pending, undefined)
  finish(answer('journal'))
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(
    trace.map((r) => r.status),
    ['Running', 'Stopped'],
  )
})

// Optional smoke measurement with real local d1 weights. Record abstentions and
// expired requests separately. Never read a workspace or log the input sample.
if (process.env.D1_TEST_PORT) {
  test('local d1 writing intent on twelve synthetic English passages', async (t) => {
    const config = {
      ...enabled,
      decision: { ...defaultDecision, port: Number(process.env.D1_TEST_PORT) },
    }
    const examples = [
      ['note', 'Buy lentils, carrots, rice and dishwasher tablets on Friday.'],
      ['journal', 'I felt proud of myself when I finally told Dad what happened today.'],
      [
        'blog',
        'Welcome back, readers. In this week’s newsletter I share three ways to plan a trip.',
      ],
      [undefined, 'Maybe a blog post or a diary entry. I have not decided.'],
      ['note', 'Photosynthesis converts sunlight into chemical energy.'],
      ['journal', 'Dear diary, I wish I could go back and change how I handled that conversation.'],
      ['blog', 'In this article, I will walk you through building a custom keyboard from scratch.'],
      [undefined, 'Please open my settings.'],
      ['note', 'Project checklist: revise storyboards, order prints, confirm dates.'],
      ['journal', 'This morning I woke up feeling lighter after yesterday’s long walk.'],
      [
        'blog',
        'Here is a guide for our readers on choosing their first camera. Subscribe for more reviews!',
      ],
      [undefined, 'Is the notebook open?'],
    ] as const
    const elapsedMs: number[] = []
    let suggestions = 0,
      correctSuggestions = 0,
      correctAbstentions = 0,
      timedOut = 0
    for (const [expected, sample] of examples) {
      const events: Run[] = []
      const actual = await writingIntent(sample, config, signal, (r) => events.push(r))
      const run = events.at(-1)
      assert.ok(run && (run.status === 'Done' || run.status === 'Timed out'))
      elapsedMs.push(Math.round(run.duration))
      if (run.status === 'Timed out') timedOut++
      else if (actual) {
        suggestions++
        if (actual === expected) correctSuggestions++
      } else if (!expected) correctAbstentions++
    }
    t.diagnostic(
      JSON.stringify({
        total: examples.length,
        suggestions,
        correctSuggestions,
        correctAbstentions,
        timedOut,
        elapsedMs,
      }),
    )
    if (timedOut === examples.length) t.skip('No d1 score arrived within the time limit')
  })
}
