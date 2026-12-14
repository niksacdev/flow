import test from 'node:test'
import assert from 'node:assert/strict'
import { filterPost, jekyllPost, privateDefaults, renderPost, slugFor } from '../src/publication'

test('private defaults exclude note metadata, tags, links, task lines, comments and embeds', () => {
  const text = [
    '\uFEFF---',
    'author: private',
    '---',
    '## Dispatch',
    'Visible text #private/staff ^private',
    'Hide [[Private/work|private]]',
    '- [x] private task',
    '> - [ ] another private task',
    '![[private.jpg]] ![private](https://private.test)',
    '%% private',
    'comment %%',
    '<!-- private -->',
    '[Visible](./private.md) and [More](https://private.test)',
    'https://private.test/?token=private&x=2',
    'www.private.test',
  ].join('\r\n')
  const html = renderPost(text)
  assert.match(html, /<h2>Dispatch<\/h2>/)
  assert.match(html, /Visible text/)
  assert.match(html, /Visible and More/)
  assert.doesNotMatch(html, /private|comment|<img|href/i)
})

test('opt-in labels never emit vault paths or embed content', () => {
  const body =
    'Read [[Private/topic#draft|Excerpt]] and [[Private/Guide]]. ![[Private/other]] #tag\n- [x] Approved'
  const html = renderPost(body, { ...privateDefaults, wiki: true, tags: true, tasks: true })
  assert.match(html, /Read Excerpt and Guide/)
  assert.match(html, /#tag/)
  assert.match(html, /☑ Approved/)
  assert.doesNotMatch(html, /Private|draft/)
})

test('web links allow only explicit HTTP(S), and HTML and images are removed', () => {
  const body = [
    '[OK](https://example.org/) [Local](file:///secrets.md) [Script](javascript:alert(1))',
    '[Hidden](https://username:password@example.org/) [Relative](../note)',
    '<img src="https://pixel.example.org">',
    '![tracker](https://pixel.example.org)',
    '<script>evil()</script>',
  ].join('\n\n')
  const html = renderPost(body, { ...privateDefaults, links: true })
  assert.match(html, /<a href="https:\/\/example.org\/">OK<\/a>/)
  assert.equal(html.match(/href/g)?.length, 1)
  assert.doesNotMatch(html, /secrets|javascript|pixel|password|evil/)
})

test('filters leave in-body horizontal rules and protect unclosed metadata', () => {
  assert.equal(filterPost('Hello\n\n---\n\nWorld'), 'Hello\n\n---\n\nWorld')
  assert.equal(filterPost('---\nprivate: true'), '')
  assert.equal(filterPost('Public %% Hidden'), 'Public')
})

test('Jekyll export has a safe filename, quoted frontmatter and inert Liquid syntax', () => {
  const post = jekyllPost(
    'Title: "News"\nlayout: custom',
    '<p>{{ example }} {% include x %}</p>',
    '2026-11-19',
    '../Crème & 秋',
  )
  assert.equal(post.filename, '2026-11-19-creme-秋.md')
  assert.match(post.content, /^---\nlayout: post\ntitle: "Title: /)
  assert.doesNotMatch(post.content, /\nlayout: custom|\{\{|\{%/)
  assert.match(post.content, /date: 2026-11-19\n---\n/)
  assert.equal(slugFor('A / B — C'), 'a-b-c')
  assert.throws(() => jekyllPost('Title', 'content', '2026-02-29', 'filename'))
  assert.throws(() => jekyllPost('Title', 'content', '2026-11-01', '/..'))
})

test('hides whole linked lines and avoids leaving headings without content', () => {
  const body =
    '## Tasks\n- [ ] Buy film\n## Route\nSee [[Kyoto]] on Tuesday.\n## Dispatch\nThe story.\n## Secret\n- [x] Done'
  assert.equal(filterPost(body), '## Dispatch\nThe story.')
  assert.equal(filterPost('## Heading'), '## Heading')
})
