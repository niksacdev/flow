import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'

const cli = '../scripts/evaluate-d1.mjs'
const { evaluate, examples } = await import(cli)

test('d1 evaluation requires an explicit loopback port or runs offline', async (t) => {
  const mock = t.mock.method(http, 'request', () => {
    throw Error('unexpected request')
  })
  for (const args of [
    [],
    ['--host', 'example.org'],
    ['--port', 'http://example.org'],
    ['--port', '443'],
    ['--port', '65536'],
    ['--port', '8087', '--port', '8088'],
    ['--port', '8087', '--margin', 'NaN'],
    ['--port', '8087', '--min-probability', '1.2'],
    ['--port', '8087', '--baseline'],
  ]) {
    await assert.rejects(evaluate(args))
  }
  const { seeded } = await evaluate(['--baseline'])
  assert.equal(seeded.total, 48)
  assert.equal(new Set(examples.map((ex: { state: string }) => ex.state)).size, 48)
  assert.equal(mock.mock.callCount(), 0)
})

test('d1 loopback client sends only synthetic data and measures abstention', async (t) => {
  let i = 0
  t.mock.method(
    http,
    'request',
    (options: http.RequestOptions, respond: (response: Readable) => void) => {
      assert.equal(options.hostname, '127.0.0.1')
      assert.equal(options.port, 8087)
      assert.equal(options.method, 'POST')
      assert.equal(options.path, '/v1/systemone')
      assert.equal(options.agent, false)
      return Object.assign(new EventEmitter(), {
        end(payload: string) {
          const { state, questions } = JSON.parse(payload)
          assert.equal(state, examples[i].state)
          assert.deepEqual(Object.keys(questions), ['route'])
          const labels = Object.keys(questions.route.criteria)
          const choice = i === 47 ? 'tasks' : examples[i].expected
          const p = i === 0 ? 0.65 : 1
          const probabilities = Object.fromEntries(
            labels.map((label) => [label, label === choice ? p : (1 - p) / (labels.length - 1)]),
          )
          const route = { type: 'choice', choice, probabilities }
          i++
          respond(
            Object.assign(Readable.from([JSON.stringify({ answers: { route } })]), {
              statusCode: 200,
            }),
          )
        },
      })
    },
  )
  const report = await evaluate(['--port', '8087'])
  assert.equal(i, 48)
  assert.equal(report.decisionServer.correct, 46)
  assert.equal(report.decisionServer.falseActions, 1)
  assert.equal(report.decisionServer.rejectRate, 12 / 48)
  assert.equal(report.seededThenDecision.correct, 47)
})

test('d1 requests reject redirects and malformed results without issuing a second request', async (t) => {
  for (const [status, body] of [
    [302, ''],
    [200, 'untrusted-text'],
    [200, '{"answers":{"route":{"choice":"tasks","type":"choice","probabilities":{}}}}'],
  ] as const) {
    const mock = t.mock.method(
      http,
      'request',
      (_: unknown, respond: (response: Readable) => void) =>
        Object.assign(new EventEmitter(), {
          end() {
            respond(
              Object.assign(Readable.from([body]), {
                statusCode: status,
                headers: { location: 'https://example.org' },
              }),
            )
          },
        }),
    )
    await assert.rejects(evaluate(['--port', '8087']), /HTTP 302|Invalid/)
    assert.equal(mock.mock.callCount(), 1)
    mock.mock.restore()
  }
})

test('d1 uses a fixed allowlist and abstains on ties or low margins', async () => {
  const { criteria, classify, decisionPrompt } = await import('../src/decision.ts')
  const source = 'close "all" panels'
  const request = JSON.parse(decisionPrompt(source))
  assert.equal(request.state, source)
  assert.deepEqual(request.questions.route.criteria, criteria)
  function choice(p: number) {
    const probabilities = Object.fromEntries(Object.keys(criteria).map((k) => [k, 0]))
    probabilities.tasks = p
    probabilities.notes = 1 - p
    return { type: 'choice', choice: 'tasks', probabilities }
  }
  assert.equal(classify(choice(0.8)), 'tasks')
  assert.equal(classify(choice(0.79)), 'clarify')
  assert.equal(classify(choice(0.54), { minimum: 0.5, margin: 0.1 }), 'clarify')
  assert.equal(classify(choice(0.5), { minimum: 0, margin: 0 }), 'clarify')
  assert.throws(() => classify({ ...choice(1), choice: 'save' }), /Invalid/)
  assert.throws(() => classify(choice(0.4)), /Inconsistent/)
  assert.throws(() => classify(choice(1.1)), /Invalid/)
  assert.throws(() => classify(choice(1), { minimum: NaN }), /thresholds/)
})
