import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eligible, menu, decide, toolFor } from '../src/ensemble'
import { remember } from '../src/vocabulary'
import { classify } from '../src/decision'
import { defaultDecision } from '../src/local'
const caps = { home: true, dialog: '', back: false, forward: false, tools: true }
const phrase = 'inspect the nearby references'
test('explicit note scope narrows d1 choices without granting new tools', () => {
  const question = 'Which references are in the current draft?'
  const { choices } = menu(caps, [], question)
  assert(choices.list_links && choices.list_tasks && choices.clarify)
  assert(!choices.tasks && !choices.settings && !choices.graph)
  assert(!menu({ ...caps, tools: false }, [], question).choices.list_links)
  assert(menu(caps, [], 'Where are all my tasks?').choices.tasks)
})
test('Decision options reflect the user’s shortcuts, capabilities and current screen', () => {
  const memory = remember([], phrase, 'list links in this note')
  const { choices } = menu(caps, memory)
  assert(choices.list_links.includes(phrase))
  assert(choices.clarify)
  assert(!choices.back && !choices.forward && !choices.home)
  const noTools = menu({ ...caps, dialog: 'Tasks', tools: false, back: true }, memory)
  assert(!noTools.choices.list_links && !noTools.choices.tasks)
  assert(!JSON.stringify(noTools.choices).includes(phrase))
  assert(noTools.choices.back && noTools.choices.home)
  assert.equal(toolFor('list links in this note'), 'list_links')
  assert.equal(toolFor('delete all notes'), undefined)
})
test('Guard quotations, compound commands, permissions and data changes before d1', () => {
  for (const negative of [
    'He said open preferences.',
    'Show tasks and settings.',
    'Please do not show the graph',
    'delete the notebook',
    'save all',
    'allow access',
    'hello\nopen tasks',
    'This is a password',
  ])
    assert(!eligible(negative), negative)
  assert(eligible(phrase))
})
test('The classifier sees only available destinations and must abstain on ties or uncertainty', () => {
  const choices = { tasks: 'tasks', graph: 'graph', clarify: 'clarify' }
  const known = {
    type: 'choice',
    choice: 'tasks',
    probabilities: { tasks: 0.91, graph: 0.04, clarify: 0.05 },
  }
  assert.equal(classify(known, {}, choices), 'tasks')
  assert.equal(
    classify({ ...known, probabilities: { tasks: 0.43, graph: 0.43, clarify: 0.14 } }, {}, choices),
    'clarify',
  )
  assert.throws(() => classify({ ...known, choice: 'propose_change' }, {}, choices))
  assert.throws(() => classify({ ...known, probabilities: { tasks: 1 } }, {}, choices))
})
test('Local classifier checks the selected model, never receives note context or draft actions and returns a suggestion', async (t) => {
  const sent: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, o: RequestInit) => {
    sent.push(url)
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'd1-2b' }] })
    const payload = JSON.parse(String(o.body))
    assert.equal(payload.state, phrase)
    assert.equal(o.credentials, 'omit')
    assert.equal(o.redirect, 'error')
    assert.deepEqual(Object.keys(payload).sort(), ['questions', 'state'])
    const probabilities = Object.fromEntries(
      Object.keys(payload.questions.route.criteria).map((k) => [k, k === 'list_links' ? 1 : 0]),
    )
    return Response.json({
      answers: { route: { type: 'choice', choice: 'list_links', probabilities } },
    })
  })
  const signal = new AbortController().signal
  assert.equal(await decide(defaultDecision, phrase, caps, [], signal), 'list links in this note')
  assert.deepEqual(sent, ['http://127.0.0.1:8087/v1/models', 'http://127.0.0.1:8087/v1/systemone'])
  await assert.rejects(
    decide({ ...defaultDecision, model: 'wrong' }, phrase, caps, [], signal),
    /missing/,
  )
  assert.equal(sent.length, 3)
})
