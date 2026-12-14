import test from 'node:test'
import assert from 'node:assert/strict'
import {
  acceptTask,
  related,
  resolveLink,
  restoreWiki,
  setTaskReminder,
  search,
  suggestions,
  summarize,
  tags,
  tasks,
  toggleTask,
} from '../src/context'
import type { Note } from '../src/types'

function note(title: string, body: string, folder = ''): Note {
  return { id: folder + '/' + title, title, body, icon: 'file', folder }
}

test('rich edits restore wiki links and tags while preserving escaped examples', () => {
  const escaped = '\\[\\[Studio\\_log#Work &amp; play|Notes\\]\\]'
  const tag = '#art\\_dept/tools\\_ink'
  const code = '`' + escaped + '`'
  const literal = [
    '~~~',
    escaped,
    tag,
    '~~~',
    '<!-- ' + escaped + ' -->',
    '\\[single\\]',
    '\\[\\[incomplete\\]',
  ].join('\r\n')
  const restored = restoreWiki(code + ' See ' + escaped + ' ' + tag + '\r\n' + literal)
  assert.equal(
    restored,
    code + ' See [[Studio_log#Work & play|Notes]] #art_dept/tools_ink\r\n' + literal,
  )
  assert.equal(restoreWiki(restored), restored)
})

test('only prose tags count, including nested and international tags', () => {
  assert.deepEqual(
    tags(
      [
        '---',
        'sample: #internal',
        '---',
        '## Garden',
        '#field/notes #FIELD/Notes #東京 #mañana #123 #ink-B',
        'https://example.com/#ignore `#ignored` [[Note#heading]] #final',
        '~~~',
        '#skip',
        '~~~',
        '<!-- #draft -->',
        '%%',
        '#skip',
        '%%',
      ].join('\n'),
    ),
    ['field/notes', '東京', 'mañana', 'ink-b', 'final'],
  )
})

test('graph distinguishes explicit links, backlinks, tags and topics', () => {
  const a = note('Atlas', '[[Log#Reports|Track]] #hike\nWarm meadows.')
  const b = note('Log', '[[Atlas]] #hike')
  const c = note('July', 'The grass grows in warm meadows.')
  const d = note('Winter', '#hike')
  const unrelated = note('Ice', 'Frost.')
  const edges = related(a, [a, b, c, d, unrelated])
  assert.deepEqual(
    edges.map((e) => e.note.title),
    ['Log', 'Winter', 'July'],
  )
  assert.deepEqual(edges[0].reasons, ['Linked from this note', 'Backlink', '#hike'])
  assert.match(edges[2].reasons[0], /Similar wording.*meadows/)
  b.body = '[[Not Atlas]]'
  assert.deepEqual(related(a, [a, b])[0].reasons, ['Linked from this note'])
})

test('ambiguous wiki names require a path or local sibling', () => {
  const a = note('Atlas', '[[Log]]')
  const b = note('Log', '', 'North')
  const c = note('Log', '', 'South')
  assert.equal(resolveLink(a, [b, c], 'Log'), undefined)
  assert.equal(resolveLink(a, [b, c], '[[South/Log#Section|alias]]'), c)
  assert.equal(resolveLink({ ...a, folder: 'North' }, [b, c], 'Log'), b)
  const disk = { ...b, id: 'vault:Books/North/days.md' }
  assert.equal(resolveLink(a, [disk], '[[North/Days]]'), disk)
})

test('search handles natural queries, exact tag filters, ordering and caps', () => {
  const a = note('Atlas', 'slope #map')
  const b = note('Terrain', 'Atlas #mapping')
  assert.deepEqual(search([b, a], 'what is Atlas?', 1), [a])
  assert.deepEqual(search([b, a], '#map'), [a])
  assert.deepEqual(search([b, a], 'cloud'), [])
})

test('example text remains searchable without authorizing a reminder', () => {
  const a = note('Release', '~~~\n- [ ] Example 2028-07-04\n~~~\n- [ ] `calendar 2028-07-04`')
  assert.deepEqual(search([a], 'Example'), [a])
  assert.deepEqual(tasks(a), [
    { noteId: '/Release', line: 3, text: '`calendar 2028-07-04`', done: false },
  ])
})

test('checkbox operations preserve unrelated lines, indentation and endings', () => {
  const body = [
    '## Heading',
    '',
    '```md',
    '- [ ] Example',
    '```',
    '   - [ ] **Call** 📅 2027-03-15 ⏰ 2027-03-13 14:05',
    '> 2. [X] Paid',
  ].join('\r\n')
  assert.deepEqual(tasks(note('Today', body)), [
    {
      noteId: '/Today',
      line: 5,
      text: 'Call',
      done: false,
      due: '2027-03-15',
      remindAt: '2027-03-13T14:05',
    },
    { noteId: '/Today', line: 6, text: 'Paid', done: true },
  ])
  assert.equal(toggleTask(body, 5), body.replace('[ ] **Call**', '[x] **Call**'))
  assert.equal(toggleTask(body, 6), body.replace('[X] Paid', '[ ] Paid'))
  assert.equal(toggleTask(body, 77), body)
})

test('suggestions require acceptance, then the day stays anchored in local time', () => {
  const now = new Date(2027, 11, 31, 23, 58)
  const a = note(
    'Tomorrow',
    'Private.\n  - I’ll call 3 friends tomorrow at 12:05 am\nNeed to skip?',
  )
  const suggestion = suggestions(a, now)[0]
  assert.equal(suggestion.remindAt, '2028-01-01T00:05')
  assert.deepEqual(tasks(a), [])
  a.body = acceptTask(a.body, suggestion.line, now)
  assert.equal(
    a.body,
    'Private.\n  - [ ] I’ll call 3 friends tomorrow at 12:05 am 📅 2028-01-01\nNeed to skip?',
  )
  assert.deepEqual(suggestions(a), [])
  assert.deepEqual(tasks(a), [suggestion])
})

test('invalid dates and times do not roll over or schedule by accident', () => {
  const entries = tasks(
    note(
      'Times',
      [
        '- [ ] Due 2027-02-29',
        '- [ ] Call @remind(2028-02-29 24:10)',
        '- [ ] Renew 📅 2028-02-29',
        '- [ ] Email ⏰ 2028-03-01T13:10',
        '- [ ] Reply tomorrow',
      ].join('\n'),
    ),
  )
  assert.deepEqual(
    entries.map((t) => t.remindAt),
    [undefined, undefined, '2028-02-29T09:00', '2028-03-01T13:10', undefined],
  )
})

test('clearing and rescheduling keep explicit deadlines and neighboring lines intact', () => {
  const n = note(
    'Proofs',
    'Drafts\r\n- [ ] Read 📅 2027-01-05 ⏰ 2027-01-04 17:00  \r\n- [ ] Print',
  )
  n.body = setTaskReminder(n.body, 1, '')
  assert.equal(n.body, 'Drafts\r\n- [ ] Read 📅 2027-01-05 ⏰ off  \r\n- [ ] Print')
  assert.equal(tasks(n)[0].remindAt, undefined)
  assert.equal(tasks(n)[0].due, '2027-01-05')
  assert.equal(tasks(n)[0].text, 'Read')
  n.body = setTaskReminder(n.body, 1, '2027-01-02T10:30')
  assert.equal(tasks(n)[0].remindAt, '2027-01-02T10:30')
  assert.equal(tasks(n)[0].due, '2027-01-05')
  const single = '- [ ] Print @remind(2027-01-02 09:30)'
  assert.equal(setTaskReminder(single, 0, ''), '- [ ] Print')
  assert.equal(setTaskReminder(single, 0, 'broken'), single)
  assert.equal(setTaskReminder('- [ ] `⏰ off`', 0, ''), '- [ ] `⏰ off`')
})

test('summary uses unique source sentences in order and excludes comments and examples', () => {
  const s =
    '## News\nLeaves are falling. Leaves are falling. Trails are open.\n<!-- No -->\n- [ ] Test'
  assert.equal(summarize(s), 'Leaves are falling. Trails are open.')
  assert.equal(summarize(s, 1), 'Leaves are falling.')
})
