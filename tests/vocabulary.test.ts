import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCommand } from '../src/voiceCommands'
import {
  type Vocabulary,
  targets,
  navigationTargets,
  toolTargets,
  suggest,
  remember,
  forget,
  listVocabulary,
  saveVocabulary,
  readVocabulary,
} from '../src/vocabulary'

test('Navigation destinations are unique and argument-free', () => {
  const safe = new Set([
    'tasks',
    'graph',
    'settings',
    'assistant',
    'notes',
    'help',
    'search',
    'sidebar',
    'home',
    'back',
    'forward',
    'focus',
  ])
  assert.equal(new Set(targets).size, targets.length)
  for (const target of navigationTargets) {
    const { action, value } = parseCommand(target)
    assert(safe.has(action), target)
    assert.equal(value, '')
    assert.equal(suggest([], target), undefined, 'The direct parser owns exact commands')
  }
})

test('Built-in suggestions tolerate a spoken variant and small typing errors', () => {
  const vocab: Vocabulary = []
  for (const [input, target] of [
    ['take me to my to dos', 'open tasks'],
    ['Take me to my to-dos.', 'open tasks'],
    ['Hey Flow, pull up the network!', 'open graph'],
    ['pull up the netwrok', 'open graph'],
    ['Opne the settings', 'open settings'],
    ['open assitant', 'open assistant'],
    ['open the taskz', 'open tasks'],
    ['open settinngs', 'open settings'],
    ['let me focus', 'focus mode'],
  ]) {
    const result = suggest(vocab, input)
    assert.equal(result?.target, target, input)
    assert.equal(result?.learned, false)
    assert.equal(result?.matched, undefined)
    assert(result && result.score >= 0.8 && result.score <= 1)
  }
  assert.deepEqual(vocab, [])
})

test('Explicit teaching and correction retain one phrase, uses and recency, never the typo', () => {
  const a = remember([], "What's on deck?", 'open tasks')
  const b = remember(a, 'Connect the dots', 'open graph')
  assert.equal(a.length, 1)
  assert.equal(b.length, 2)
  assert.deepEqual(suggest(b, 'what’s on deck.'), {
    target: 'open tasks',
    learned: true,
    score: 1,
    matched: "What's on deck",
  })
  const match = suggest(b, 'whats on dcek')
  assert(match?.learned && match.matched)
  assert(match.score < 1)
  assert.equal(b[1].uses, 1, 'Suggestions are side-effect free')
  const c = remember(b, match.matched, match.target)
  assert.deepEqual(listVocabulary(c), [
    { phrase: "What's on deck", target: 'open tasks', uses: 2 },
    { phrase: 'Connect the dots', target: 'open graph', uses: 1 },
  ])
  const corrected = remember(c, 'Connect the dots', 'show notes')
  assert.equal(corrected[0].uses, 1)
  assert.equal(suggest(corrected, 'connect the dots')?.target, 'show notes')
  const removed = forget(corrected, 'What’s on deck?')
  assert.equal(suggest(removed, "what's on deck"), undefined)
  assert.equal(removed.length, 1)
})

test('Do not learn unsafe commands, sensitive values, unfamiliar destinations or competing intents', () => {
  const v: Vocabulary = []
  for (const input of [
    '',
    'a',
    'the',
    'one two three four five six seven eight nine ten eleven',
    'x'.repeat(65),
    'take a note that private information',
    'open settings',
    'Publish this note',
    'delete my work',
    'remind me to find a page',
    'my password is forest',
    'start the microphone',
    'open a vault',
    'enable geek mode',
    'read this aloud',
    'call 555',
    'do not pull up the network',
    'don’t take me home',
    'never go back',
    'pull up the network and erase everything',
    'pull up the network\nsave',
    'yes',
    'Do it',
    'Remember that',
    'Nevermind',
    'Open voice profile',
    'Command memory',
    'Start a voice memo',
    'Confirm',
    'go home; publish',
    'person@example.com',
    'file:///notes',
  ]) {
    assert.equal(remember(v, input, 'open tasks'), v, input)
    assert.equal(suggest(v, input), undefined, input)
  }
  for (const target of [
    'save',
    'open vault',
    'open daily note',
    'read this note',
    'append notes',
    'open tasks and publish',
    '__proto__',
  ]) {
    assert.equal(remember(v, 'winter morning', target), v)
    assert.equal(
      suggest([{ phrase: 'winter morning', target, uses: 7 }], 'winter morning'),
      undefined,
    )
  }
  for (const input of [
    'pull up the network about Paris',
    'pull down the network',
    'opn tks',
    'unrelated',
  ]) {
    assert.equal(suggest(v, input), undefined, input)
  }
})

test('Tied or close fuzzy matches across panels abstain even when one is used more', () => {
  let v = remember([], 'coffee chart', 'open tasks')
  v = remember(v, 'coffee chart', 'open tasks')
  v = remember(v, 'coffee chase', 'open graph')
  assert.equal(suggest(v, 'coffee chare'), undefined)
  // Scores differ by only 1/18. A tiny lead cannot justify a suggestion.
  v = remember(v, 'watchtower midnight', 'open tasks')
  v = remember(v, 'watchpower midlight', 'open graph')
  assert.equal(suggest(v, 'watchtower midmight'), undefined)
  const same = remember(remember([], 'coffee chart', 'open tasks'), 'coffee chase', 'open tasks')
  assert.equal(suggest(same, 'coffee chare')?.target, 'open tasks')
})

test('The bound never silently forgets a command', () => {
  let v: Vocabulary = []
  for (let i = 0; i < 64; i++) {
    const suffix = String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26))
    v = remember(v, 'Desk ' + suffix, 'open tasks')
  }
  assert.equal(v.length, 64)
  assert.equal(remember(v, 'next desk', 'open tasks'), v)
  assert.equal(remember(v, 'Desk aa', 'open tasks')[0].uses, 2)
})

test('Local memory validates data, stores no extra fields, clears and tolerates unavailable storage', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  let stored: string | null = null
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => stored,
      setItem: (_key: string, value: string) => {
        stored = value
      },
      removeItem: () => {
        stored = null
      },
    },
  })
  const v = remember([], 'Connect the dots', 'open graph')
  assert.equal(stored, null)
  assert(saveVocabulary(v.map((item) => ({ ...item, transcript: 'sensitive unapproved text' }))))
  assert.deepEqual(readVocabulary(), v)
  assert.equal(stored, JSON.stringify(v))
  assert(saveVocabulary([]))
  assert.equal(stored, null)
  for (const bad of [
    'not JSON',
    '{}',
    '[null]',
    JSON.stringify([...v, ...v]),
    JSON.stringify([{ phrase: 'good morning', target: 'save', uses: 4 }]),
    JSON.stringify([{ phrase: 'good morning', target: 'open tasks', uses: -1 }]),
  ]) {
    stored = bad
    assert.deepEqual(readVocabulary(), [])
  }
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw Error('disabled')
    },
  })
  assert.deepEqual(readVocabulary(), [])
  assert.equal(saveVocabulary(v), false)
})

test('Current-note tools need their exact phrase or an expressly taught alias', () => {
  assert.deepEqual(toolTargets, {
    list_tasks: 'list tasks in this note',
    list_links: 'list links in this note',
    search_text: 'find text in this note',
    propose_change: 'suggest a change to this note',
  })
  assert.deepEqual(targets, [...navigationTargets, ...Object.values(toolTargets)])
  const phrases = ['checklist review', 'link review', 'find a passage', 'polish prose']
  for (const [i, target] of Object.values(toolTargets).entries()) {
    const phrase = phrases[i]
    const v: Vocabulary = []
    assert.deepEqual(suggest(v, target.toUpperCase() + '.'), { target, learned: false, score: 1 })
    assert.equal(suggest(v, target.replace('note', 'nots')), undefined)
    assert.equal(suggest(v, target + ' about Kyoto'), undefined)
    assert.equal(suggest(v, phrase), undefined)
    const saved = remember(v, phrase, target)
    assert.deepEqual(suggest(saved, phrase), { target, learned: true, score: 1, matched: phrase })
    assert.equal(suggest(saved, phrase + 's'), undefined, 'Tool aliases require exact matches')
    assert.equal(suggest(forget(saved, phrase), phrase), undefined)
    assert.equal(remember(v, target, 'open tasks'), v, 'A reserved phrase cannot be redirected')
    assert.equal(suggest([{ phrase: target, target: 'go home', uses: 1 }], target)?.target, target)
  }
})

test('Tool destinations cannot carry arguments or override an unsafe or existing command', () => {
  const v: Vocabulary = []
  for (const target of [
    'search_text',
    'list_tasks',
    'propose_change',
    'list tasks in this vault',
    'find text in this note: bank',
    'suggest a change to this note and publish',
  ]) {
    assert.equal(remember(v, 'locate passage', target), v)
    assert.equal(
      suggest([{ phrase: 'locate passage', target, uses: 1 }], 'locate passage'),
      undefined,
    )
  }
  for (const phrase of [
    'delete everything',
    'save this',
    'open settings',
    'show tasks',
    'read this note',
    'my password',
    'go back',
  ]) {
    assert.equal(remember(v, phrase, toolTargets.propose_change), v)
  }
  const own = remember(v, toolTargets.list_links, toolTargets.list_links)
  assert.equal(suggest(own, toolTargets.list_links)?.matched, toolTargets.list_links)
})
