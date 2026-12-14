import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  BudgetExceeded,
  budgetForMedia,
  budgets,
  modelBudget,
  slowFrameMs,
  withinBudget,
} from '../src/latency'
import { createTrace, defaultDecision, defaults, quickAIEnabled, type Run } from '../src/local'
import { runAgent } from '../src/agent'
import { findMatch, initialTaste } from '../src/match'
import { decide } from '../src/ensemble'
import { listModels } from '../src/ai'
import { transcribe } from '../src/recorder'

const clock = () => {
  let now = 0
  return {
    read: () => now,
    advance: (n: number) => {
      now += n
    },
  }
}
const request = {
  prompt: 'Review this excerpt',
  context: 'Private text',
  config: { model: 'local', port: 18080, tools: true },
}
const call = {
  choices: [
    {
      finish_reason: 'tool_calls',
      message: {
        tool_calls: [
          { id: 'id1', type: 'function', function: { name: 'read_excerpt', arguments: '{}' } },
        ],
      },
    },
  ],
}

test('all media types share the feature map and have finite limits', () => {
  assert.deepEqual(
    [undefined, 'audio/wav', 'image/png', 'video/mp4'].map((type) =>
      budgetForMedia(type ? { type } : undefined),
    ),
    ['text', 'audio', 'vision', 'video'],
  )
  assert(Object.values(budgets).every((ms) => Number.isInteger(ms) && ms > 0 && ms < 120000))
  assert(quickAIEnabled({ ...defaults, quickAI: true }))
  assert(!quickAIEnabled(defaults))
})

test('an expired clock wins even if a transport ignores cancellation and returns later', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let finish!: (v: string) => void
  let pending!: AbortSignal
  const result = withinBudget('command', undefined, (signal) => {
    pending = signal
    return new Promise((resolve) => {
      finish = resolve
    })
  })
  t.mock.timers.tick(budgets.command - 1)
  assert(!pending.aborted)
  t.mock.timers.tick(1)
  await assert.rejects(result, BudgetExceeded)
  assert(pending.aborted)
  finish('ignored')
  const done = await withinBudget('summary', undefined, async (signal) => signal)
  t.mock.timers.tick(budgets.summary + 1)
  assert(!done.aborted, 'a finished request must release its timeout')
})

test('discovery and inference share one deadline, including a delayed event loop before tool dispatch', async (t) => {
  const time = clock()
  t.mock.method(performance, 'now', time.read)
  const execute = t.mock.fn(async () => 'never')
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string) => {
    time.advance(budgets.reply * 0.55)
    return Response.json(url.endsWith('/models') ? { data: [{ id: 'local' }] } : call)
  })
  await assert.rejects(
    runAgent({
      ...request,
      verifyRoute: true,
      budget: 'reply',
      externalTools: [
        {
          name: 'read_excerpt',
          description: 'Read approved excerpt',
          inputSchema: {
            type: 'object',
            properties: {},
            required: [],
            additionalProperties: false,
          },
          execute,
        },
      ],
    }),
    { name: 'BudgetExceeded', budget: 'reply' },
  )
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(execute.mock.callCount(), 0)
})

test('a slow tool cannot restart the clock or send another message', async (t) => {
  const time = clock()
  t.mock.method(performance, 'now', time.read)
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    time.advance(budgets.text * 0.5)
    return Response.json(call)
  })
  const execute = t.mock.fn(async () => {
    time.advance(budgets.text * 0.6)
    return 'late'
  })
  await assert.rejects(
    runAgent({
      ...request,
      externalTools: [
        {
          name: 'read_excerpt',
          description: 'Read approved excerpt',
          inputSchema: {
            type: 'object',
            properties: {},
            required: [],
            additionalProperties: false,
          },
          execute,
        },
      ],
    }),
    { name: 'BudgetExceeded', budget: 'text' },
  )
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(execute.mock.callCount(), 1)
})

test('blocked discovery times out on its own and inside a custom audio route', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise(() => {}))
  const listing = listModels()
  t.mock.timers.tick(budgets.discovery)
  await assert.rejects(listing, { name: 'BudgetExceeded', budget: 'discovery' })
  const audio = transcribe(new File(['test'], 'a.wav', { type: 'audio/wav' }), {
    ...defaults,
    routes: { Audio: request.config },
  })
  t.mock.timers.tick(budgets.transcription)
  await assert.rejects(audio, { name: 'BudgetExceeded', budget: 'transcription' })
  assert.equal(fetch.mock.callCount(), 2)
})

test('d1 has separate deadlines for commands and reversible charm matching', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.mock.method(globalThis, 'fetch', () => new Promise(() => {}))
  const signal = new AbortController().signal
  const match = findMatch(initialTaste, true, defaultDecision, signal)
  const command = decide(
    defaultDecision,
    'which references are nearby',
    { home: true, dialog: '', back: false, forward: false, tools: true },
    [],
    signal,
  )
  t.mock.timers.tick(budgets.charm)
  assert.deepEqual(await match, { charm: 'wave', source: 'Preference', fallback: true })
  t.mock.timers.tick(budgets.command - budgets.charm)
  await assert.rejects(command, { name: 'BudgetExceeded', budget: 'command' })
  assert(!signal.aborted)
})

test('slow frames cancel only the optional work and the monitor cleans up', async (t) => {
  const browser = globalThis as typeof globalThis & Record<string, unknown>
  const journal = new EventTarget()
  let tick!: FrameRequestCallback
  const names = ['document', 'requestAnimationFrame', 'cancelAnimationFrame'] as const
  const before = names.map((name) => Object.getOwnPropertyDescriptor(browser, name))
  t.after(() =>
    names.forEach((name, i) => {
      const prop = before[i]
      if (prop) Object.defineProperty(browser, name, prop)
      else Reflect.deleteProperty(browser, name)
    }),
  )
  const cancel = t.mock.fn()
  Object.assign(browser, {
    document: journal,
    requestAnimationFrame: (cb: FrameRequestCallback) => {
      tick = cb
      return 1
    },
    cancelAnimationFrame: cancel,
  })
  let bound!: AbortSignal
  const quick = modelBudget('tags', 12345, undefined, (s) => {
    bound = s
    return new Promise(() => {})
  })
  tick(0)
  tick(slowFrameMs)
  tick(slowFrameMs + 16)
  tick(slowFrameMs * 2 + 16)
  assert(!bound.aborted)
  tick(slowFrameMs * 3 + 16)
  await assert.rejects(quick, { name: 'AbortError' })
  assert(bound.aborted)
  assert.equal(cancel.mock.callCount(), 1)
  assert.equal(await modelBudget('text', 12345, undefined, async () => 42), 42)
  assert.equal(cancel.mock.callCount(), 1)
})

test('Geek mode records one terminal status with a monotonic duration and no prompt', (t) => {
  const time = clock()
  t.mock.method(performance, 'now', time.read)
  const records: Run[] = []
  const emit = (r: Run) => records.push(r)
  createTrace(defaults, 'Text', request.config, 'summary', emit).report('Done')
  const trace = createTrace({ geek: true }, 'Text', request.config, 'summary', emit)
  time.advance(3500)
  trace.report('Timed out')
  trace.report('Done')
  assert.deepEqual(
    records.map((r) => r.status),
    ['Running', 'Timed out'],
  )
  assert.equal(records[1].duration, 3500)
  assert.equal(records[1].budget, 'summary')
  assert(!JSON.stringify(records).includes('Private text'))
})
