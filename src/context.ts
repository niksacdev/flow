import type { Note } from './types'

export type Connection = { note: Note; reasons: string[]; score: number }
export type Task = {
  noteId: string
  /** Zero-based source line including blank lines and code. */
  line: number
  text: string
  done: boolean
  due?: string
  /** Local wall-clock time, suitable for datetime-local. */
  remindAt?: string
}

const normalize = (s: string) => s.normalize('NFC').toLowerCase()
const words = (s: string) => normalize(s).match(/[\p{L}\p{N}]+/gu) ?? []
const stop = new Set(
  (
    'about after also and are before been being but can could did does for from had has have ' +
    'day here how into its just like may need next note now one our out should some start take that the their them then there ' +
    'these they this those through today tomorrow was want way were what when where which who will with would you your'
  ).split(' '),
)

function topics(s: string) {
  return words(s).filter(
    (w) =>
      !stop.has(w) &&
      /\p{L}/u.test(w) &&
      (w.length > 2 || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(w)),
  )
}

// Keep line numbers intact. Examples and comments shouldn't create reminders.
export function prose(body: string): string[] {
  const lines = body.split(/\r?\n/)
  const end = /^\uFEFF?---\s*$/.test(lines[0])
    ? lines.findIndex((s, i) => i > 0 && /^(?:---|\.\.\.)\s*$/.test(s))
    : -1
  let fence = ''
  let comment = ''
  return lines.map((s, i) => {
    if (i <= end) return ''
    if (fence) {
      const marker = s.trim()
      if (marker.startsWith(fence) && !marker.split(fence[0]).join('')) fence = ''
      return ''
    }
    if (comment) {
      if (s.includes(comment)) comment = ''
      return ''
    }
    fence = s.match(/^\s*(`{3,}|~{3,})/)?.[1] ?? ''
    if (fence) return ''
    const clean = s.replace(/`[^`]*`|<!--.*?-->|%%.*?%%/g, (chunk) => ' '.repeat(chunk.length))
    const open = clean.match(/<!--|%%/)
    if (!open) return clean
    comment = open[0] === '%%' ? '%%' : '-->'
    return clean.slice(0, open.index)
  })
}

// Tiptap escapes brackets and underscores on serialization. Undo those escapes
// only for complete Obsidian links and tag tokens in prose.
export function restoreWiki(markdown: string): string {
  if (!markdown.includes('\\[\\[') && !markdown.includes('\\_')) return markdown
  const visible = prose(markdown)
  const tokens =
    /(?<!\\)\\\[\\\[([^\[\]\n]+?)\\\]\\\]|(?<![\p{L}\p{N}_\\])#[\p{L}\p{M}\p{N}_\/-]*(?:\\_[\p{L}\p{M}\p{N}_\/-]*)+/gu
  return markdown
    .split('\n')
    .map((line, i) =>
      line.replace(tokens, (token, title, offset) => {
        if (!visible[i].startsWith(token, offset)) return token
        return title
          ? '[[' + title.replace(/\\([_~*])/g, '$1').replace(/&amp;/g, '&') + ']]'
          : token.replace(/\\_/g, '_')
      }),
    )
    .join('\n')
}

const wiki = /!?\[\[([^[\]\n]+)\]\]/g
function targetName(s: string) {
  return normalize(
    s
      .replace(/^!?\[\[|\]\]$/g, '')
      .split(/[|#]/)[0]
      .trim()
      .replace(/\.(?:md|markdown)$/i, '')
      .replace(/^\//, ''),
  )
}
function findTags(text: string) {
  const result = new Set<string>()
  const content = text.replace(wiki, ' ')
  for (const match of content.matchAll(
    /(?:^|[\s([,{;>])#([\p{L}\p{M}\p{N}_-]+(?:\/[\p{L}\p{M}\p{N}_-]+)*)/gu,
  )) {
    if (!/^\d+$/.test(match[1])) result.add(normalize(match[1]))
  }
  return [...result]
}

export function tags(body: string) {
  return findTags(prose(body).join('\n'))
}

function plain(text: string) {
  return text
    .replace(wiki, (_, target: string) => target.split('|').pop()!)
    .replace(/!?\[([^[\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\*\*|__|~~/g, '')
    .trim()
}

function analyze(note: Note) {
  const lines = prose(note.body)
  const source = note.body.split(/\r?\n/)
  const content = lines.join('\n')
  const links = [...content.matchAll(wiki)].map((m) => targetName(m[1])).filter(Boolean)
  const counts = new Map<string, number>()
  const text = content.replace(wiki, ' ').replace(/(?:https?:\/\/|#)\S+/g, ' ')
  for (const term of topics(note.title + ' ' + text)) counts.set(term, (counts.get(term) ?? 0) + 1)
  return {
    title: normalize(note.title),
    folder: normalize(note.folder),
    body: note.body,
    content: normalize(note.body),
    links,
    tags: findTags(content),
    counts,
    checkboxes: lines.flatMap((s, line) => {
      const m = checkbox.exec(s)
      if (!m) return []
      const raw = checkbox.exec(source[line])
      // An inline command can be the whole task. Show it, but never interpret
      // dates inside code as instructions to set a reminder.
      const title = raw && raw[4].includes('`') && !/<!--|%%/.test(raw[4]) ? raw[4] : m[4]
      return title.trim() ? [{ line, text: label(title), done: m[2] !== ' ', ...timing(m[4]) }] : []
    }),
    proposals: lines.flatMap((s, line) => {
      const text = s.replace(bullet, '').trim()
      return isCommitment(text) ? [{ line, text }] : []
    }),
  }
}

// The index only lives as long as its in-memory note. No vault copy on disk.
const cache = new WeakMap<Note, ReturnType<typeof analyze>>()
function index(note: Note) {
  const cached = cache.get(note)
  if (
    cached &&
    cached.body === note.body &&
    cached.title === normalize(note.title) &&
    cached.folder === normalize(note.folder)
  )
    return cached
  const entry = analyze(note)
  cache.set(note, entry)
  return entry
}

function resolver(notes: Note[]) {
  const names = new Map<string, string | null>()
  const paths = new Map<string, string | null>()
  function add(table: Map<string, string | null>, key: string, id: string) {
    table.set(key, table.has(key) && table.get(key) !== id ? null : id)
  }
  for (const n of notes) {
    const folder = normalize(n.folder)
    const stem = n.id.startsWith('vault:') ? targetName(n.id.split('/').pop()!) : ''
    for (const key of [normalize(n.title), stem].filter(Boolean)) {
      add(names, key, n.id)
      if (folder) add(paths, folder + '/' + key, n.id)
    }
  }
  return (note: Note, link: string) => {
    const local = normalize(note.folder) + '/' + link
    if (note.folder && paths.has(local)) return paths.get(local)
    return paths.has(link) ? paths.get(link) : names.get(link)
  }
}

export function resolveLink(note: Note, notes: Note[], target: string) {
  const id = resolver(notes)(note, targetName(target))
  return notes.find((n) => n.id === id)
}

export function related(note: Note, notes: Note[]): Connection[] {
  const source = index(note)
  const resolve = resolver(notes.some((n) => n.id === note.id) ? notes : [...notes, note])
  const outgoing = new Set(source.links.map((link) => resolve(note, link)))
  const count = new Map<string, number>()
  const others = notes
    .filter((n) => n.id !== note.id)
    .map((other) => {
      const data = index(other)
      const common: string[] = []
      const smaller = data.counts.size < source.counts.size ? data.counts : source.counts
      for (const word of smaller.keys()) {
        if (source.counts.has(word) && data.counts.has(word)) {
          common.push(word)
          count.set(word, (count.get(word) ?? 0) + 1)
        }
      }
      return { other, data, common }
    })
  const result: Connection[] = []
  for (const { other, data, common } of others) {
    const reasons: string[] = []
    let score = 0
    if (outgoing.has(other.id)) {
      reasons.push('Linked from this note')
      score += 10
    }
    if (data.links.some((link) => resolve(other, link) === note.id)) {
      reasons.push('Backlink')
      score += 8
    }
    const shared = data.tags.filter((tag) => source.tags.includes(tag))
    if (shared.length) {
      reasons.push(shared.map((t) => '#' + t).join(' '))
      score += 3 + Math.min(2, shared.length - 1)
    }
    if (common.length >= 2) {
      // Prefer distinctive vocabulary. A text guess cannot outrank a tag.
      const weight = (w: string) =>
        Math.log(1 + others.length / count.get(w)!) *
        Math.log(1 + Math.min(source.counts.get(w)!, data.counts.get(w)!))
      common.sort((a, b) => weight(b) - weight(a))
      const similarity =
        common.reduce((sum, w) => sum + weight(w), 0) /
        Math.sqrt(data.counts.size * source.counts.size)
      if (similarity > 0.05) {
        reasons.push('Similar wording · ' + common.slice(0, 3).join(', '))
        score += Math.min(2, similarity)
      }
    }
    if (score) result.push({ note: other, reasons, score })
  }
  return result.sort((a, b) => b.score - a.score)
}

export function search(notes: Note[], query: string, limit = 20): Note[] {
  const q = normalize(query.trim())
  if (!q) return notes.slice(0, limit)
  const terms = [...new Set(words(q).filter((t) => !stop.has(t)))]
  const filters = findTags(q)
  return notes
    .map((note) => {
      const data = index(note)
      if (!filters.every((t) => data.tags.includes(t))) return { note, score: 0 }
      let score = data.title === q ? 100 : data.title.includes(q) ? 40 : 0
      if (data.content.includes(q)) score += 20
      if (data.folder.includes(q)) score += 4
      for (const term of terms) {
        if (data.title.includes(term)) score += 8
        if (data.tags.includes(term)) score += 6
        if (data.content.includes(term)) score += 1 + Math.log1p(data.counts.get(term) ?? 0)
      }
      return { note, score }
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.note)
}

const checkbox = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+)(.*)$/
export function isCommitment(text: string) {
  return commitment.test(text) && !text.endsWith('?')
}
const commitment =
  /^(?:i(?:['’]ll| will| need to| must| should| have to)|we(?:['’]ll| will| need to| must| should| have to)|need to|remind me to|remember to|follow up with|todo\s*[:–-]|action(?: item)?\s*[:–-])(?:\s+|$)/i
const dateToken = /\b(\d{4}-\d{2}-\d{2})(?=\b|T\d)/
const reminder = /(?:⏰|🔔|@(?:remind|reminder)?\(?)\s*(\d{4}-\d{2}-\d{2})(?=\b|T\d)/i
const reminderToken =
  /(?:⏰\s*off\b|(?:⏰|🔔|@(?:remind|reminder)?\(?)\s*\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2}(?:\s*[ap]m)?)?\)?)/gi
const relative = /\b(today|tomorrow|tonight)\b/i
const pad = (v: number) => String(v).padStart(2, '0')
const localDate = (d: Date) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')

function timing(text: string, now?: Date) {
  const when = reminder.exec(text)
  const relativeDay = now && relative.exec(text)
  let due = /(?:📅|due:?|by)\s*(\d{4}-\d{2}-\d{2})\b/i.exec(text)?.[1] ?? dateToken.exec(text)?.[1]
  if (!due && relativeDay && now) {
    const day = new Date(now)
    if (/tomorrow/i.test(relativeDay[1])) day.setDate(day.getDate() + 1)
    due = localDate(day)
  }
  if (!due || localDate(new Date(due + 'T12:00')) !== due) return {}
  if (/⏰\s*off\b/i.test(text)) return { due }
  const day = when?.[1] ?? due
  const clock =
    /(?:\bT|\bat\s+|(?=\b\d{1,2}(?::\d{2}|\s*[ap]m\b)))(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i.exec(
      when ? text.slice(when.index + when[0].length) : text.replace(dateToken, ''),
    )
  let hour = /tonight/i.test(text) ? 18 : 9
  let minute = 0
  if (clock) {
    hour = Number(clock[1])
    minute = Number(clock[2] ?? 0)
    if (clock[3]) {
      if (hour < 1 || hour > 12) return { due }
      hour = (hour % 12) + (/pm/i.test(clock[3]) ? 12 : 0)
    }
    if (hour > 23 || minute > 59) return { due }
  }
  const remindAt = day + 'T' + pad(hour) + ':' + pad(minute)
  const actual = new Date(remindAt)
  if (localDate(actual) !== day || actual.getHours() !== hour) return { due }
  return { due, remindAt }
}

function label(s: string) {
  return plain(s.replace(reminderToken, '').replace(/📅\s*\d{4}-\d{2}-\d{2}/g, '')) || s.trim()
}

export function tasks(note: Note): Task[] {
  return index(note).checkboxes.map((task) => ({ noteId: note.id, ...task }))
}

const bullet = /^(\s*)(?:(?:[-*+]|\d+[.)])\s+)?/
export function suggestions(note: Note, now = new Date()): Task[] {
  return index(note).proposals.map(({ line, text }) => ({
    noteId: note.id,
    line,
    text: label(text),
    done: false,
    ...timing(text, now),
  }))
}

function editLine(body: string, line: number, edit: (s: string) => string) {
  const lines = body.split('\n')
  if (!Number.isInteger(line) || line < 0 || line >= lines.length) return body
  const s = lines[line]
  lines[line] = edit(s.replace(/\r$/, '')) + (s.endsWith('\r') ? '\r' : '')
  return lines.join('\n')
}

export function toggleTask(body: string, line: number) {
  return editLine(body, line, (s) =>
    s.replace(checkbox, (_, a, mark, b, rest) => a + (mark === ' ' ? 'x' : ' ') + b + rest),
  )
}

/** A deadline remains visible even if its automatic reminder is turned off. */
export function setTaskReminder(body: string, line: number, value: string) {
  if (value && !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return body
  return editLine(body, line, (s) => {
    if (!checkbox.test(s)) return s
    const visible = prose(s)[0]
    const without = s.replace(reminderToken, (token, offset) =>
      visible.startsWith(token, offset) ? '' : token,
    )
    const next = value
      ? ' ⏰ ' + value.replace('T', ' ')
      : timing(prose(without)[0]).due
        ? ' ⏰ off'
        : ''
    return without.trimEnd() + next + (s.match(/\s+$/)?.[0] ?? '')
  })
}

export function acceptTask(body: string, line: number, now = new Date()) {
  return editLine(body, line, (s) => {
    const text = s.replace(bullet, '')
    if (!commitment.test(text)) return s
    const { due } = timing(text, now)
    const anchor = due && !dateToken.test(text) ? ' 📅 ' + due : ''
    return s.replace(bullet, (_, indent) => indent + '- [ ] ') + anchor
  })
}

export function summarize(body: string, limit = 3): string {
  const content = prose(body)
  const tagsOnly = /^(?:\s*#[\p{L}\p{M}\p{N}_/-]+)+\s*$/u
  const lines = content.filter(
    (s) => !/^\s*#{1,6}\s/.test(s) && !checkbox.test(s) && !tagsOnly.test(s),
  )
  const sentences = [
    ...new Set(
      lines
        .flatMap((s) =>
          plain(s.replace(bullet, '').replace(/^>\s*/, '')).split(/(?<=[.!?。？！])\s+/),
        )
        .filter((s) => s.length > 0),
    ),
  ]
  if (!sentences.length)
    return content
      .filter((s) => checkbox.test(s))
      .slice(0, limit)
      .join('\n')
  const frequency = new Map<string, number>()
  const rows = sentences.map((sentence, position) => {
    const unique = new Set(topics(sentence))
    for (const t of unique) frequency.set(t, (frequency.get(t) ?? 0) + 1)
    return { sentence, position, unique }
  })
  const score = ({ position, unique }: (typeof rows)[number]) =>
    [...unique].reduce((sum, t) => sum + frequency.get(t)!, 0) / Math.sqrt(unique.size || 1) +
    1 / (position + 1)
  return rows
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit)
    .sort((a, b) => a.position - b.position)
    .map((r) => r.sentence)
    .join(' ')
}
