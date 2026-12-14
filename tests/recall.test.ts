import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Note } from '../src/types'
import { chooseMatch, isRecall, recall } from '../src/recall'

function page(title: string, body = '', folder = ''): Note {
  return { id: folder + '/' + title, title, body, folder, icon: 'file' }
}
const essay = page(
  'Small models, big ideas',
  '#draft #newsletters\n\nIntro for subscribers.\n\nLiquid Foundation Models run on a laptop.',
  'Writing',
)
const research = page(
  'Liquid models',
  'LFM3 runs locally.\n\nReferences include [[Editor’s letter]].',
)
const linked = page('Editor’s letter', 'A personal story about hardware.', 'Writing')
const finance = page('Liquid assets', 'Cash reserve.', 'Writing')
const design = page('Architecture', 'A scale model.', 'Writing')
const other = page('Dinner', 'Cooking on Friday.')
const notes = [research, finance, design, other, essay, linked]

test('recognizes conversational requests without treating dictation as navigation', () => {
  for (const prompt of [
    'show my post that we were writing about liquid model',
    'What notes did we work on about AI?',
    'Hey Flow, can you find my essay?',
    'show me the writing from Kyoto',
    'search for travel',
    'I’m looking for an article on photography',
    'Where did we leave off?',
    'Pull up the blog about cameras',
    'Open Kyoto coffee guide',
  ])
    assert.equal(isRecall(prompt), true, prompt)
  for (const prompt of [
    'Remind me to find a note about travel',
    'Take a note: show me the writing from Kyoto',
    'Create a new note called Search',
    'Add a task to find my article',
    'Let’s work on the second one',
    'Show my settings',
    'Open the daily note',
    'The note about travel should mention trains.',
  ])
    assert.equal(isRecall(prompt), false, prompt)
})

test('a spoken request favors a matching draft and cites one-hop links', () => {
  const hits = recall(notes, 'show my post that we were writing about liquid model', [
    finance.id,
    essay.id,
  ])
  assert.equal(hits[0].note, essay)
  assert.equal(hits[0].excerpt, 'Liquid Foundation Models run on a laptop.')
  assert.match(hits[0].reason, /Writing/)
  assert.match(hits[0].reason, /Recently opened/)
  assert.ok(hits.some((m) => m.note === research))
  assert.match(hits.find((m) => m.note === linked)!.reason, /Linked with “Liquid models”/)
  assert.ok(hits.every((m) => ![finance, design, other].includes(m.note)))
  assert.deepEqual(recall(notes, 'find my notes about blue whales', [essay.id]), [])
})

test('recognizes spoken acronyms, tags, plural forms and a transposed character', () => {
  const a = page('On-device inference', '#liquid-models\n\nAn introduction.')
  const b = page('Testing', 'LFM3 benchmarks on the Mac.')
  const c = page('A coffee guide', '#cafés')
  const d = page('Testing 2', 'LFM2 benchmarks.')
  assert.match(recall([a], 'search liquid model')[0].reason, /#liquid-models/)
  assert.equal(recall([b, d], 'What notes did we work on about L F M three?')[0].note, b)
  assert.deepEqual(
    recall([b, d], 'search LFM3').map((r) => r.note.id),
    [b.id],
  )
  assert.equal(recall([c], 'Find my notes on cafes')[0].note, c)
  assert.equal(recall([a], 'Find the liqiud models draft')[0].note, a)
  assert.equal(recall([a], 'search blueprints').length, 0)
})

test('recent work is restricted to supplied ids and does not outrank a better title match', () => {
  const a = page('Kyoto', 'A guide')
  const b = page('Travel', 'Kyoto')
  const c = page('Housework', '')
  assert.deepEqual(
    recall([a, b, c], 'Where did we leave off?', [b.id, a.id]).map((m) => m.note),
    [b, a],
  )
  assert.deepEqual(recall([a, b, c], 'Where did we leave off?'), [])
  assert.equal(recall([a, b, c], 'Show me the writing from Kyoto', [b.id])[0].note, a)
})

test('excerpt is a short relevant passage and updates when a note changes', () => {
  const a = page(
    'Letters',
    '---\nprivate: first\n---\n' + 'Another sentence. '.repeat(30) + 'The orchids have opened.',
  )
  const found = recall([a], 'find orchid')[0]
  assert.ok(found.excerpt.length < 170)
  assert.match(found.excerpt, /orchids/)
  a.body = '<!-- orchids -->\nA garden made of moss.'
  assert.deepEqual(recall([a], 'find orchids'), [])
  assert.equal(recall([a], 'search moss')[0].note, a)
  a.body = '~~~\nExample\norchids\n~~~\nReal text'
  assert.deepEqual(recall([a], 'find orchids'), [])
})

test('spoken and typed tag filters require real tags', () => {
  const included = page('Opening', '#travel/japan')
  const excluded = page('Travel Japan', 'Japan is on my list.')
  const pages = [excluded, included]
  for (const input of ['Find #travel/japan', 'Show me notes tagged with travel Japan']) {
    assert.deepEqual(
      recall(pages, input).map((r) => r.note),
      [included],
    )
  }
})

test('ordinals and title follow-ups select only a valid, unambiguous result', () => {
  const options = [page('Kyoto coffee guide'), page('Kyoto mornings'), page('Tokyo itinerary')]
  for (const [prompt, expected] of [
    ['Let’s work on second one.', 1],
    ['the first option please', 0],
    ['Last one', 2],
    ['number 2', 1],
    ['go with number two', 1],
    ['Option 3', 2],
    ['2nd', 1],
    ['second to last one', 1],
    ['Open the Kyoto coffee guide.', 0],
    ['the one about Tokyo', 2],
    ['work on Kyoto', undefined],
    ['number 7', undefined],
    ['choose 0', undefined],
    ['save the second one', undefined],
    ['Which notes did I work on about Tokyo?', undefined],
    ['add two more notes', undefined],
  ] as const)
    assert.equal(chooseMatch(options, prompt), expected, prompt)
  assert.equal(chooseMatch([], 'last one'), undefined)
  assert.equal(chooseMatch([options[0], options[0]], 'Kyoto coffee guide'), undefined)
})
