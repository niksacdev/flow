import { marked, Renderer } from 'marked'

export type PublishOptions = {
  wiki: boolean
  tags: boolean
  tasks: boolean
  links: boolean
}

export const privateDefaults: PublishOptions = {
  wiki: false,
  tags: false,
  tasks: false,
  links: false,
}

export function slugFor(title: string) {
  return title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .slice(0, 70)
    .replace(/^-+|-+$/g, '')
}

export function localDate() {
  const now = new Date()
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')
}

// Perform privacy filtering before parsing so note syntax can't become HTML.
export function filterPost(body: string, options = privateDefaults) {
  const source = body
    .replace(/\r\n?/g, '\n')
    .replace(
      /^\uFEFF?---[ \t]*\n[\s\S]*?(?:^(?:---|\.\.\.)[ \t]*(?:\n|$)|(?![\s\S]))/m,
      (match, offset) => (offset === 0 ? '' : match),
    )
    .replace(/%%[\s\S]*?(?:%%|$)|<!--[\s\S]*?(?:-->|$)/g, '')
  const original = source.split('\n')
  const text = source
    .replace(/!\[\[[^\]\n]*\]\]/g, '')
    .replace(/^.*\[\[.*$/gm, (line) => (options.wiki ? line : ''))
    .replace(/\[\[([^\]\n]*)\]\]/g, (_, target: string) => {
      const [path, alias] = target.split('|')
      return (alias || path.split('#')[0].split('/').pop() || '').replace(
        /[^\p{L}\p{M}\p{N} ._-]/gu,
        '',
      )
    })
    .replace(/^(?:[ \t]*>[ \t]*)*[ \t]*(?:[-+*]|\d+[.)])\s+\[[^\]\n]\][^\n]*/gm, (line) =>
      options.tasks ? line : '',
    )
    .replace(/(^|[\s([,])#[\p{L}\p{M}\p{N}_/-]+/gu, (tag, prefix: string) =>
      options.tags ? tag : prefix,
    )
    .replace(/[ \t]+\^[\w-]+[ \t]*$/gm, '')
  // Omit an empty section left by hiding its entire list or linked paragraph.
  const lines = text.split('\n')
  let nextHeading = 0
  let filtered = false
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].trim()) {
      filtered ||= !!original[i]?.trim()
      continue
    }
    const depth = lines[i].match(/^(#{1,6})[ \t]/)?.[1].length
    if (depth && filtered && depth >= nextHeading) {
      lines[i] = ''
      continue
    }
    nextHeading = depth || 7
    filtered = false
  }
  return lines.join('\n').trim()
}

// Reject embeds and HTML at the parser itself, before the browser sees them.
export function renderPost(body: string, options = privateDefaults) {
  const renderer = new Renderer()
  renderer.image = renderer.html = () => ''
  renderer.checkbox = ({ checked }) => (checked ? '☑ ' : '☐ ')
  renderer.link = function ({ href, tokens, raw }) {
    const label = this.parser.parseInline(tokens)
    if (options.links && /^https?:\/\//i.test(href)) {
      try {
        const url = new URL(href)
        if (!url.username && !url.password) {
          return `<a href="${url.href.replaceAll('&', '&amp;')}">${label}</a>`
        }
      } catch {
        /* Keep only the visible label for malformed links. */
      }
    }
    return raw.startsWith('[') ? label : ''
  }
  return marked.parse(filterPost(body, options), { renderer, async: false, gfm: true })
}

// Markdown accepts block HTML. Reusing the reviewed HTML keeps the file and
// clipboard equivalent and avoids reintroducing hidden links via raw source.
export function jekyllPost(title: string, safeHtml: string, date: string, slug: string) {
  const validDate =
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  const name = slugFor(slug)
  if (!validDate || !name || !title.trim())
    throw new Error('Check the headline, date and filename.')
  const headline = JSON.stringify(title.trim().replaceAll('<', '&lt;').replaceAll('>', '&gt;'))
  // Liquid evaluates templates before the Markdown parser runs.
  const body = safeHtml.replaceAll('{', '&#123;')
  return {
    filename: `${date}-${name}.md`,
    content: `---\nlayout: post\ntitle: ${headline}\ndate: ${date}\n---\n\n${body}\n`,
  }
}
