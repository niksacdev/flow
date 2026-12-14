import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findMatch, moods, purposes, preferenceMatch, type Taste } from '../src/match'
import { defaultDecision } from '../src/local'

const study: Taste = { purpose: 'Study notes', mood: 'Focused' }
const valid = {
  type: 'choice',
  choice: 'planet',
  probabilities: { planet: 0.9, jelly: 0.04, bloom: 0.02, star: 0.02, wave: 0.02 },
}
test('The preference-only charm match stays offline and every design is reachable', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () => {
    throw Error()
  })
  const seen = new Set()
  for (const purpose of purposes)
    for (const mood of moods)
      for (const voice of [true, false]) {
        const input = { purpose, mood }
        const match = await findMatch(input, voice, null, new AbortController().signal)
        assert.equal(match.charm, preferenceMatch(input, voice))
        assert.equal(match.source, 'Preference')
        seen.add(match.charm)
      }
  assert.equal(seen.size, 5)
  assert.equal(network.mock.calls.length, 0)
})
test('Only three explicit labels reach the local charm classifier', async (t) => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, r: RequestInit) => {
    calls.push(url)
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'd1-2b' }] })
    const body = JSON.parse(String(r.body))
    assert.deepEqual(Object.keys(body.questions), ['charm'])
    assert.equal(body.questions.charm.type, 'choice')
    assert.equal(body.state, 'Preferred input: Text. I make Study notes. I want a Focused space.')
    assert.doesNotMatch(JSON.stringify(body), /top-secret|note-body|alias example/)
    assert.equal(r.credentials, 'omit')
    return Response.json({
      answers: {
        charm: {
          ...valid,
          choice: 'star',
          probabilities: { ...valid.probabilities, star: 0.9, planet: 0.02 },
        },
      },
    })
  })
  const unsafe = { ...study, notes: ['note-body'], key: 'top-secret', memory: 'alias example' }
  // Return a different choice from the deterministic option to prove the model is used.
  assert.deepEqual(await findMatch(unsafe, false, defaultDecision, new AbortController().signal), {
    charm: 'star',
    source: 'd1',
  })
  assert.deepEqual(calls, ['http://127.0.0.1:8087/v1/models', 'http://127.0.0.1:8087/v1/systemone'])
})
test('Malformed output, foreign labels, ambiguity and a missing classifier keep an honest fallback', async (t) => {
  const pending = [
    { ...valid, choice: 'other' },
    { ...valid, probabilities: { planet: 0.45, jelly: 0.45, bloom: 0.04, wave: 0.03, star: 0.03 } },
    { choice: 'planet' },
    null,
  ]
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'd1-2b' }] })
    const charm = pending.shift()
    if (charm === null) throw Error('offline')
    return Response.json({ answers: { charm } })
  })
  for (let i = 0; i < 4; i++)
    assert.deepEqual(await findMatch(study, true, defaultDecision, new AbortController().signal), {
      charm: 'planet',
      source: 'Preference',
      fallback: true,
    })
  await assert.rejects(findMatch(study, true, defaultDecision, AbortSignal.abort()), {
    name: 'AbortError',
  })
})
