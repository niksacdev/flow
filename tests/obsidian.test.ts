import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { BudgetExceeded, budgets, withinBudget } from '../src/latency'
import {
  defaultObsidian,
  obsidianTools,
  previewOutline,
  revokeObsidian,
  scopeIssue,
} from '../src/obsidian'

const enabled = {
  ...defaultObsidian,
  enabled: true,
  note: 'Work/Weekly notes.md',
  token: 'fixture-key',
}
const signal = new AbortController().signal
function fixture(t: TestContext, result: unknown, approve = () => true) {
  const calls: { url: string; init: RequestInit }[] = []
  const prompts: string[] = []
  const originalConfirm = globalThis.confirm
  const originalFetch = globalThis.fetch
  t.after(() => {
    globalThis.confirm = originalConfirm
    globalThis.fetch = originalFetch
  })
  globalThis.confirm = (message?: string) => {
    prompts.push(String(message))
    return approve()
  }
  globalThis.fetch = async (url, init = {}) => {
    assert.equal(prompts.length, calls.length + 1)
    calls.push({ url: String(url), init })
    return result instanceof Response
      ? result
      : Response.json({
          id: 1,
          jsonrpc: '2.0',
          result: {
            resultType: 'complete',
            content: [{ type: 'text', text: JSON.stringify(result) }],
          },
        })
  }
  return { calls, prompts }
}

test('Obsidian starts disabled, no contact during configuration, fixed local route and path', (t) => {
  const { calls, prompts } = fixture(t, {})
  assert.deepEqual(obsidianTools(defaultObsidian), [])
  for (const note of [
    '',
    '../Hidden.md',
    '/vault/X.md',
    '.obsidian/data.md',
    'sub/.hidden.md',
    'folder',
    'a//b.md',
    'folder\\x.md',
    '%2e%2e/file.md',
    'A\u202e.md',
    '*.md',
  ]) {
    assert.deepEqual(obsidianTools({ ...enabled, note }), [])
  }
  for (const path of [
    '//remote.test/mcp/',
    'https://remote.test/mcp',
    '/mcp?dest=evil',
    '/mcp/#',
    '/../../mcp',
    '/other',
    '/%3a/mcp',
  ])
    assert.ok(scopeIssue({ ...enabled, path }))
  for (const port of [-1, 80, 1.5, 65536, Number.NaN]) assert.ok(scopeIssue({ ...enabled, port }))
  assert.ok(scopeIssue({ ...enabled, token: 'key\r\nfoo: bar' }))
  assert.equal(scopeIssue({ ...enabled, path: '/vault/mcp', port: 27800 }), '')
  const list = obsidianTools(enabled)
  assert.deepEqual(
    list.map((t) => t.name),
    ['obsidian_note_outline'],
  )
  assert.ok(!JSON.stringify(list).includes(enabled.note))
  assert.ok(!JSON.stringify(list).includes(enabled.token))
  assert.equal(calls.length + prompts.length, 0)
})

test('declined, aborted, and model-supplied arguments never contact the plugin', async (t) => {
  const { calls, prompts } = fixture(t, {}, () => false)
  const [outline] = obsidianTools(enabled)
  await assert.rejects(outline.execute({ path: 'Other.md' }, signal), /arguments/)
  await assert.rejects(outline.execute({ name: 'vault_write' }, signal), /arguments/)
  await assert.rejects(outline.execute({}, AbortSignal.abort()))
  await assert.rejects(outline.execute({}, signal), /declined/)
  revokeObsidian(enabled)
  await assert.rejects(outline.execute({}, signal), /aborted/)
  assert.equal(prompts.length, 1)
  assert.equal(calls.length, 0)
})

test('approval after the model deadline never sends the plugin key or note path', async (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const { calls, prompts } = fixture(t, { headings: {} }, () => {
    // The browser cannot run timeout callbacks during a synchronous confirmation.
    now += budgets.text + 1
    return true
  })
  const [outline] = obsidianTools(enabled)
  await assert.rejects(
    withinBudget('text', undefined, (bound) => outline.execute({}, bound)),
    BudgetExceeded,
  )
  assert.equal(prompts.length, 1)
  assert.equal(calls.length, 0)
})

test('each outline read asks separately and sends one sessionless call to the selected path', async (t) => {
  const result = {
    headings: { Alpha: { Beta: {} }, Gamma: {} },
    blocks: ['private-id'],
    frontmatterFields: ['private-key'],
  }
  const { calls, prompts } = fixture(t, result)
  const [outline] = obsidianTools(enabled)
  assert.equal(await previewOutline(enabled, signal), '# Alpha\n## Beta\n# Gamma')
  assert.equal(await outline.execute({}, signal), '# Alpha\n## Beta\n# Gamma')
  assert.equal(calls.length, 2)
  assert.match(prompts[0], /Settings only/)
  assert.match(prompts[1], /local model/)
  for (const message of prompts) {
    assert.ok(message.includes(enabled.note))
    assert.ok(!message.includes(enabled.token))
    assert.ok(message.includes('http://127.0.0.1:27123/mcp/'))
  }
  const { url, init } = calls[0]
  assert.equal(url, 'http://127.0.0.1:27123/mcp/')
  assert.equal(init.redirect, 'error')
  assert.equal(init.credentials, 'omit')
  assert.equal(init.referrerPolicy, 'no-referrer')
  const headers = new Headers(init.headers)
  assert.equal(headers.get('Authorization'), 'Bearer ' + enabled.token)
  assert.equal(headers.get('Mcp-Method'), 'tools/call')
  assert.equal(headers.get('Mcp-Name'), 'vault_get_document_map')
  const body = JSON.parse(String(init.body))
  assert.equal(body.method, 'tools/call')
  assert.deepEqual(body.params.arguments, { path: enabled.note })
  assert.equal(body.params._meta['io.modelcontextprotocol/protocolVersion'], '2026-07-28')
})

test('body permission returns bounded prose and excludes frontmatter and linked metadata', async (t) => {
  const { calls } = fixture(t, {
    path: enabled.note,
    frontmatter: { secret: 'ignored' },
    backlinks: ['other.md'],
    content: '---\ntitle: Private\n---\nBody ' + enabled.token + ' ' + 'X'.repeat(7000),
  })
  const [, read] = obsidianTools({ ...enabled, readBody: true })
  const supplied = await read.execute({}, signal)
  assert.equal(JSON.parse(String(calls[0].init.body)).params.name, 'vault_read')
  assert.ok(supplied.startsWith('Body [redacted] '))
  assert.ok(supplied.endsWith('[excerpt ends]'))
  assert.ok(supplied.length < 6100)
  assert.doesNotMatch(supplied, /other.md|Private|ignored|fixture-key/)
})

test('an unexpected file never reaches the local model', async (t) => {
  fixture(t, { path: 'Elsewhere.md', content: 'private' })
  await assert.rejects(
    obsidianTools({ ...enabled, readBody: true })[1].execute({}, signal),
    /Unexpected/,
  )
})

test('oversized Obsidian responses are cut off', async (t) => {
  fixture(t, { headings: { ['x'.repeat(1024 * 1024)]: {} } })
  await assert.rejects(previewOutline(enabled, signal), /1 MiB/)
})
