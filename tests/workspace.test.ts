import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import {
  adjustLayout,
  compose,
  emptyLayout,
  layoutCommand,
  loadLayout,
  storeLayout,
  toolNames,
  type Layout,
  type Tool,
} from '../src/workspace'
import {
  isInlineTool,
  isTool,
  modelHints,
  toolIds,
  workspaceRegistry,
} from '../src/workspaceRegistry'
import { studyCards } from '../src/studyCards'

const draft = '## First steps\n- [ ] Call Pat'

test('registered tool IDs, labels, commands and placements agree', () => {
  assert.deepEqual(toolIds, ['outline', 'tasks', 'connections', 'tags', 'format', 'review'])
  assert.deepEqual(toolIds.filter(isInlineTool), [
    'outline',
    'tasks',
    'connections',
    'format',
    'review',
  ])
  assert.ok(Object.isFrozen(workspaceRegistry))
  for (const id of toolIds) {
    assert.ok(isTool(id))
    const entry = workspaceRegistry[id]
    assert.ok(Object.isFrozen(entry))
    assert.equal(entry.id, id)
    assert.equal(entry.label, toolNames[id])
    assert.equal(entry.modelHint, modelHints[id])
    assert.deepEqual(layoutCommand('Show ' + entry.label), { op: 'show', tools: [id] })
    assert.deepEqual(layoutCommand('Hide ' + entry.label), { op: 'hide', tools: [id] })
  }
  for (const value of ['constructor', 'toString', '__proto__', 'publish', 'Study cards', 1, null])
    assert.equal(isTool(value), false)
})

test('offline writing tools follow the available content, including spoken commitments', () => {
  assert.deepEqual(compose('', 'note', false, undefined, emptyLayout), ['tags'])
  assert.deepEqual(compose('A thought', 'blog', false, [], emptyLayout), ['tags'])
  assert.deepEqual(compose('Today I felt good.', 'journal', false, undefined, emptyLayout), [])
  assert.deepEqual(compose('I need to call Pat.', 'note', true, undefined, emptyLayout), [
    'tasks',
    'connections',
    'tags',
  ])
  assert.deepEqual(compose(draft, 'blog', false, [], emptyLayout), ['outline', 'tasks', 'tags'])
  assert.deepEqual(compose(draft, 'blog', false, ['connections'], emptyLayout), [
    'outline',
    'tasks',
    'tags',
  ])
})

test('comments, code and metadata cannot supply cues or run a layout command', () => {
  const examples = [
    '---',
    draft,
    '---',
    '~~~',
    draft,
    '~~~',
    '<!--',
    draft,
    '-->',
    'hide the tags',
  ].join('\n')
  for (const text of [examples, '---\n' + draft, 'a'.repeat(6000) + '\n' + draft]) {
    assert.deepEqual(compose(text, 'note', false, ['outline', 'tasks'], emptyLayout), ['tags'])
  }
})

test('personal choices come first, even when empty, and hidden tools stay hidden', () => {
  const layout: Layout = { show: ['format', 'outline'], hide: ['tasks', 'tags'] }
  assert.deepEqual(compose('', 'journal', false, undefined, layout), ['format', 'outline'])
  assert.deepEqual(compose(draft, 'blog', true, ['tasks', 'connections'], layout), [
    'format',
    'outline',
    'connections',
  ])
  assert.deepEqual(compose(draft, 'blog', true, ['tasks', 'outline'], emptyLayout), [
    'tasks',
    'outline',
    'tags',
  ])
  assert.deepEqual(compose('', 'note', false, ['connections', 'outline', 'tasks'], emptyLayout), [
    'tags',
  ])
  const mixed = ['constructor', 'format', 'format', '__proto__', 'publish'] as Tool[]
  assert.deepEqual(compose('', 'note', false, mixed, { show: ['tags'], hide: ['tags'] }), [
    'tags',
    'format',
  ])
})

test('a single spoken action can mix several named tools, in order', () => {
  assert.deepEqual(layoutCommand('Show my outline and tasks.'), {
    op: 'show',
    tools: ['outline', 'tasks'],
  })
  assert.deepEqual(layoutCommand('Hide the tags!'), { op: 'hide', tools: ['tags'] })
  assert.deepEqual(
    layoutCommand(
      'Could you show me the table of contents, related notes, and my to-do list, please?',
    ),
    {
      op: 'show',
      tools: ['outline', 'connections', 'tasks'],
    },
  )
  assert.deepEqual(layoutCommand('Dayleaf, please close my formatting tools and labels'), {
    op: 'hide',
    tools: ['format', 'tags'],
  })
  for (const phrase of [
    'Hey Flow, quiz me!',
    'Flow, show study cards',
    'show flashcards',
    'show flash cards',
  ]) {
    assert.deepEqual(layoutCommand(phrase), { op: 'show', tools: ['review'] })
  }
  assert.deepEqual(layoutCommand('Open checklist and tasks'), { op: 'show', tools: ['tasks'] })
  assert.deepEqual(layoutCommand('Remember this layout'), { op: 'remember' })
  assert.deepEqual(layoutCommand('Automatic layout'), { op: 'reset' })
  assert.deepEqual(layoutCommand('Forget saved layout'), { op: 'forget' })
  assert.deepEqual(layoutCommand('Forget my saved layout'), { op: 'forget' })
})

test('reject incomplete, mixed, negated and captured utterances in full', () => {
  for (const text of [
    'show',
    'hide the',
    'show tags and',
    'show tasks or tags',
    'show tasks and hide tags',
    'show tags and publish',
    'show tags, then outline',
    'do not show links',
    'show tags\nhide links',
    'title this show my outline',
    'take a note remember this layout',
    'tag this tasks',
    'save it',
    'show my tasks from last week',
    'forget my notes',
    'remember this layout and style',
    'quiz me and publish',
    'write down quiz me',
  ])
    assert.equal(layoutCommand(text), undefined, text)
})

test('focus, manual changes and reset are reversible without changing earlier layouts', () => {
  const change = (layout: Layout, text: string) => adjustLayout(layout, layoutCommand(text)!)
  const focus = change(emptyLayout, 'Just my words')
  assert.deepEqual(compose(draft, 'note', true, ['format'], focus), [])
  const opened = change(focus, 'Show tags and connections')
  assert.deepEqual(compose('', 'journal', false, [], opened), ['tags', 'connections'])
  const closed = change(opened, 'Hide tags')
  assert.deepEqual(closed.show, ['connections'])
  assert.equal(new Set([...closed.show, ...closed.hide]).size, toolIds.length)
  assert.deepEqual(change(closed, 'Reset the layout'), emptyLayout)
  assert.deepEqual(focus.hide, Object.keys(toolNames))
  assert.deepEqual(emptyLayout, { show: [], hide: [] })
})

test('review is suggested only for available cards and remains under manual control', () => {
  const body = 'Q: Capital of France?\nA: Paris'
  assert.deepEqual(compose(body, 'note', false, undefined, emptyLayout), ['review', 'tags'])
  assert.deepEqual(compose(body, 'blog', false, ['review'], emptyLayout), ['review', 'tags'])
  assert.deepEqual(compose(draft, 'note', false, ['review'], emptyLayout), [
    'outline',
    'tasks',
    'tags',
  ])
  const manual = adjustLayout(emptyLayout, layoutCommand('Quiz me')!)
  assert.deepEqual(compose('', 'journal', false, [], manual), ['review'])
  const hidden = adjustLayout(manual, layoutCommand('Hide study cards')!)
  assert.deepEqual(compose(body, 'note', false, ['review'], hidden), ['tags'])
})

test('cards preserve literal term definitions and paired questions, in order', () => {
  const input = [
    '## Physics',
    '- **Speed**: distance over time',
    '1. Momentum :: mass × velocity',
    'Force = mass × acceleration',
    '力 — force',
    'Q: SI unit of force?',
    'A: Newton',
    'Question: SI unit of power? Answer: Watt',
    'Speed: distance over time',
  ].join('\r\n')
  assert.deepEqual(studyCards(input), [
    { front: 'Speed', back: 'distance over time' },
    { front: 'Momentum', back: 'mass × velocity' },
    { front: 'Force', back: 'mass × acceleration' },
    { front: '力', back: 'force' },
    { front: 'SI unit of force?', back: 'Newton' },
    { front: 'SI unit of power?', back: 'Watt' },
  ])
})

test('examples, links, metadata and hidden or incomplete answers never become cards', () => {
  const hidden = [
    '---',
    'key: secret',
    '---',
    '~~~',
    'Example: code',
    '~~~',
    '    Indented: code',
    '%%',
    'Term: hidden',
    '%%',
    '<!-- Term: secret -->',
    'Term: visible <!-- secret -->',
    'Term: \x60code\x60',
    'Term: https://example.org',
    'Term: www.example.org',
    'Term: example.org',
    'Term: [link](notes.md)',
    'Term: [[Notes|private]]',
    'TODO: buy bread',
    'Q: Where?',
    '<!-- hidden -->',
    'A: hidden',
    'Question: alone?',
    'Not a definition.',
  ].join('\n')
  assert.deepEqual(studyCards(hidden), [])
  assert.deepEqual(studyCards('---\nkey: secret'), [])
  assert.deepEqual(studyCards('x'.repeat(5990) + '\nTest: incomplete answer'), [])
  assert.deepEqual(studyCards('x'.repeat(6000) + '\nTest: beyond limit'), [])
  const many = Array.from({ length: 25 }, (_, i) => 'Term' + i + ': Definition').join('\n')
  assert.equal(studyCards(many).length, 20)
})

function storage(t: TestContext, value: unknown) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { value, configurable: true })
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
}

test('only explicit storage calls remember and forget allowlisted preferences per writing kind', (t) => {
  const data = new Map<string, string>()
  storage(t, {
    getItem: data.get.bind(data),
    setItem: data.set.bind(data),
    removeItem: data.delete.bind(data),
  })
  const layout = adjustLayout(emptyLayout, layoutCommand('Show tasks')!)
  compose(draft, 'blog', true, ['outline'], layout)
  adjustLayout(layout, { op: 'remember' })
  assert.equal(data.size, 0)
  assert(storeLayout('blog', { ...layout, body: 'private', hide: ['tags', 'untrusted'] } as Layout))
  assert.deepEqual(
    [...data.values()].map((raw) => JSON.parse(raw)),
    [{ show: ['tasks'], hide: ['tags'] }],
  )
  assert.deepEqual(loadLayout('blog'), { show: ['tasks'], hide: ['tags'] })
  assert.deepEqual(loadLayout('journal'), emptyLayout)
  assert(storeLayout('journal', layout))
  assert(storeLayout('blog'))
  assert.deepEqual(loadLayout('blog'), emptyLayout)
  assert.deepEqual(loadLayout('journal'), layout)
  assert.equal(data.size, 1)
})

test('malformed or blocked device storage leaves the session usable', (t) => {
  let raw = '{"show":["tasks","constructor","tasks"],"hide":["tasks","format"]}'
  storage(t, { getItem: () => raw })
  assert.deepEqual(loadLayout('blog'), { show: ['tasks'], hide: ['format'] })
  raw = '{'
  assert.deepEqual(loadLayout('note'), emptyLayout)
  assert.equal(storeLayout('note', emptyLayout), false)
  assert.equal(storeLayout('journal'), false)
})
