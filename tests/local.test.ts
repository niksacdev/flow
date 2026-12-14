import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaults, mediaType, routeFor, checkRoute, totals, validRoute } from '../src/local'
import type { AgentStep } from '../src/agent'
test('Reroute one media type while keeping the other inputs on LFM3', () => {
  const prefs = { ...defaults, routes: { Audio: { port: 9898, model: 'speech', tools: false } } }
  assert.equal(routeFor(prefs, mediaType({ type: 'audio/mpeg' })).model, 'speech')
  assert.equal(routeFor(prefs, 'Audio').tools, false)
  for (const kind of [
    mediaType(),
    mediaType({ type: 'image/png' }),
    mediaType({ type: 'video/mp4' }),
  ])
    assert.equal(routeFor(prefs, kind).model, 'lfm3-omni')
  assert.throws(() => mediaType({ type: 'application/pdf' }))
  assert(!validRoute({ model: 'abc', port: 99999, tools: false }))
})
test('Check custom model ID before allowing note submission', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: [{ id: 'other' }] }),
  )
  await assert.rejects(
    checkRoute({ model: 'mine', port: 11555 }, new AbortController().signal),
    /missing/,
  )
  assert.equal(fetch.mock.calls.length, 1)
})
test('Combine provider counts and compute throughput from summed generation time', () => {
  const a = {
    index: 1,
    model: 'fixture',
    elapsedMs: 100,
    finishReason: 'stop',
    promptTokens: 10,
    completionTokens: 2,
    generationMs: 100,
    tools: [],
  } as AgentStep
  const b = {
    index: 1,
    model: 'fixture',
    elapsedMs: 100,
    finishReason: 'stop',
    promptTokens: 22,
    completionTokens: 4,
    generationMs: 500,
    tools: [],
  } as AgentStep
  assert.deepEqual(totals([a, b]), { prompt: 32, completion: 6, tokens: 38, speed: 10, tools: [] })
  assert.equal(totals([a, { ...b, promptTokens: undefined }]).tokens, undefined)
  assert.equal(totals([]).tokens, undefined)
})
