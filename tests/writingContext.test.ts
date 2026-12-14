import test from 'node:test'
import assert from 'node:assert/strict'
import { inferKind, writingContext } from '../src/writingContext'
import { tags } from '../src/context'
import type { Note } from '../src/types'

function note(title: string, body: string): Note {
  return { id: '/' + title, title, body, folder: '', icon: 'file' }
}

test('writing kind uses direct openings or tags, and respects a manual format choice', () => {
  assert.equal(inferKind('Draft a new blog post about calligraphy'), 'blog')
  assert.equal(inferKind('Write an article about calligraphy'), 'blog')
  assert.equal(inferKind('Plant walks #BLOG'), 'blog')
  assert.equal(inferKind('Dear diary, I noticed something.'), 'journal')
  assert.equal(inferKind('Yesterday I got my first seedling.'), 'journal')
  assert.equal(inferKind('I read a blog post about calligraphy.'), 'note')
  assert.equal(inferKind(''), 'note')
  const draft = writingContext('Write a blog post about Liquid AI and voice.', 'note', [])
  assert.equal(draft.title, 'Liquid AI and voice')
  assert.deepEqual(draft.tags, [{ value: 'note', kind: 'intent', reason: 'Note' }])
})

test('title prefers readable Markdown and preserves ordinary opening words', () => {
  const body = 'First thoughts\n# **Life** by [[Ganges|the river]] #travel\nIn spring.'
  assert.equal(writingContext(body, 'journal', []).title, 'Life by the river')
  assert.equal(
    writingContext('About three years ago. I saw a wave.', 'note', []).title,
    'About three years ago',
  )
  assert.equal(
    writingContext('Dear diary, I noticed the sun.', 'journal', []).title,
    'I noticed the sun',
  )
  assert.equal(writingContext('#quiet', 'note', []).title, '')
  assert.equal(writingContext('', 'note', []).title, '')
  assert.equal(Array.from(writingContext('🌼'.repeat(100), 'note', []).title).length, 60)
})

test('location candidates require a mention, with no device or vault location', () => {
  const draft = writingContext(
    'I spent the morning in Kyoto, stopping for coffee at the river.',
    'journal',
    [],
  )
  assert.equal(draft.title, 'I spent the morning in Kyoto')
  assert.deepEqual(draft.tags[1], {
    value: 'kyoto',
    kind: 'place',
    reason: 'Mentioned “in Kyoto”',
  })
  for (const [text, value] of [
    ['I saw the show at the park in New York City.', 'new-york-city'],
    ['In March we traveled to São Paulo.', 'são-paulo'],
    ['On holiday near Bogotá.', 'bogotá'],
    ['Walk #place/東京', 'place/東京'],
  ]) {
    const result = writingContext(text, 'note', [])
    assert.equal(result.tags.find((t) => t.kind === 'place')?.value, value)
  }
  for (const text of ['In Obsidian', 'In March', 'A sketch of Kyoto']) {
    assert.ok(!writingContext(text, 'note', []).tags.some((t) => t.kind === 'place'))
  }
})

test('frontmatter, examples, comments and text outside the sample cannot supply cues', () => {
  const hidden = [
    '---',
    'tags: #blog #place/secret',
    '---',
    '~~~',
    'Go to work in Berlin #journal',
    '~~~',
    '<!-- I learned. #style/reflective -->',
    '%% in Rome %%',
    '`#place/Paris`',
  ].join('\n')
  assert.equal(inferKind(hidden), 'note')
  assert.deepEqual(writingContext(hidden, 'note', []), writingContext('', 'note', []))
  assert.equal(inferKind('---\n#blog\n' + 'x'.repeat(6100) + '\n---'), 'note')
  assert.equal(inferKind('x'.repeat(6100) + ' #blog'), 'note')
})

test('graph borrowing requires a matching term and never copies adjacent private tags or bodies', () => {
  const related = note('Brew', '#coffee #secret #place/home #style/reflective\nPrivate writing')
  const text = 'Have coffee with [[Brew]]'
  const draft = writingContext(text, 'note', [related])
  assert.equal(draft.style, 'Reflective')
  assert.deepEqual(draft.related, [{ id: '/Brew', title: 'Brew', reason: 'Linked from this note' }])
  assert.deepEqual(draft.tags.slice(1), [
    { value: 'coffee', kind: 'context', reason: 'Also tagged in “Brew”' },
  ])
  related.body = '#tea #style/playful'
  const changed = writingContext(text, 'note', [related])
  assert.equal(changed.style, 'Playful')
  assert.equal(changed.tags.length, 1)
  assert.equal(writingContext(text + ' #tone/original', 'note', [related]).style, 'My own words')
  assert.equal(writingContext(text, 'note', []).style, undefined)
  assert.equal(writingContext(text, 'note', [note('Brew', '#coffeehouse')]).tags.length, 1)
})

test('tags round-trip through Obsidian and suggestions and related results are bounded', () => {
  const notes = Array.from({ length: 7 }, (_, i) => note(String(i), '#travel'))
  const draft = writingContext(
    'Write. Walk. Repeat! #travel #Travel #café #paper #pen #test',
    'blog',
    notes,
  )
  assert.equal(draft.style, 'Short & sharp')
  assert.equal(draft.related.length, 3)
  const values = draft.tags.map((t) => t.value)
  assert.deepEqual(values, ['blog', 'travel', 'café', 'paper', 'pen'])
  assert.deepEqual(tags(values.map((v) => '#' + v).join(' ')), values)
  assert.equal(writingContext('Paint with me. I love paint.', 'note', []).tags[1].value, 'paint')
})
