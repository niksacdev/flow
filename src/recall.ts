import { related, tags } from './context'
import type { Note } from './types'

export type RecallMatch = { note: Note; reason: string; excerpt: string }

const normalize = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

function utterance(input: string) {
  return normalize(input)
    .replace(
      /^(?:(?:hey|okay|ok|yes|yeah|sure|actually|please|flow|dayleaf|day leaf|could (?:you|we)|can (?:you|we)|would you|will you|lets|let us) )+/,
      '',
    )
    .replace(/ (?:please|thanks|thank you)$/, '')
}

const lookup =
  /^(?:find|search(?: for)?|look (?:up|for)|show(?: me)?|bring (?:me )?up|pull up|locate|recall|retrieve|get me|take me to|go (?:back )?to|open|(?:im|i am|were|we are) looking for|i want to find|help me find)\b/
const question =
  /^(?:(?:what|which|where|do|did|have|are|is|was|were|remind me|continue|resume)\b.*\b(?:notes?|pages?|drafts?|writings?|posts?|articles?|blogs?|essays?|documents?|written|wrote|work(?:ing|ed)? on|write about|know about)|where (?:did )?(?:we|i) leave off)\b/
const writing = /\b(?:writing|drafts?|posts?|blogs?|newsletters?|articles?|essays?|substack)\b/
const recentWork =
  /\b(?:last|latest|recent|recently|earlier|leave off|work(?:ed|ing)? on|(?:we|i) (?:were|was) writing)\b/

export function isRecall(input: string): boolean {
  const s = utterance(input)
  if (
    /^(?:(?:show|open|go to) (?:me )?(?:the |my )?(?:settings|tasks|reminders|graph|sidebar|help|commands|assistant|obsidian vault|daily note|geek mode|search|notes)$|remind me to )/.test(
      s,
    )
  )
    return false
  return lookup.test(s) || question.test(s)
}

const noise = new Set(
  (
    'a an the about regarding for of from on to by in it this that those these my our me you i we they us ive weve im ' +
    'and or with is are was were have had did do has some any ever all related tagged mentions mentioning called named titled ' +
    'what which where into can could would please been want wanted up back go yet last most recent recently latest earlier leave off old know started ' +
    'note notes writing writings wrote write written working work worked page pages document documents docs doc post posts ' +
    'blog blogs article articles essay essays draft drafts one ones show find search open continue resume remind'
  ).split(' '),
)

// Spoken acronyms and typography vary across transcriptions.
function tokens(text: string): string[] {
  return normalize(text)
    .replace(/\bl f m\b/g, 'lfm')
    .replace(/\ba i\b/g, 'ai')
    .replace(
      /\blfm(?:\s*(three|3|two|2))?\b/g,
      (_, v) =>
        'liquid foundation model' + (v ? ' ' + (v === 'three' ? '3' : v === 'two' ? '2' : v) : ''),
    )
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 4 ? w.replace(/ies$/, 'y').replace(/(?<![siu])s$/, '') : w))
}

function topic(s: string) {
  const request = s.replace(lookup, '')
  const terms = tokens(request).filter((t) => !noise.has(t))
  if (terms.includes('liquid') && terms.includes('model')) {
    // Both "Liquid AI models" and "Liquid Foundation Models" are spoken
    // variants. Retain a specific version if the speaker gave one.
    return [...new Set(terms.filter((t) => t !== 'ai' && t !== 'foundation'))].slice(0, 16)
  }
  return [...new Set(terms)].slice(0, 16)
}

// One spelling error or adjacent transposition in a longer word. Short terms
// and numbers must match exactly, particularly release numbers and dates.
function near(a: string, b: string) {
  if (
    Math.min(a.length, b.length) < 5 ||
    Math.abs(a.length - b.length) > 1 ||
    !/^[a-z]+$/.test(a + b)
  )
    return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length !== b.length)
    return a.length > b.length ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i)
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && b[i] === a[i + 1] && a.slice(i + 2) === b.slice(i + 2))
  )
}

type Row = { text: string; words: Set<string> }
function row(text: string): Row {
  return { text, words: new Set(tokens(text)) }
}
function inspect(note: Note) {
  const labels = tags(note.body)
  const lines = note.body
    .replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/, '')
    .replace(/<!--[\s\S]*?(?:-->|$)|%%[\s\S]*?(?:%%|$)/g, ' ')
    .replace(/^[ \t]*(\x60{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[ \t]*$|(?![\s\S]))/gm, ' ')
    .replace(/!?\[\[([^[\]\n]+)\]\]/g, (_, s: string) => s.split('|').pop()!)
    .replace(/!?\[([^[\]\n]*)\]\([^)]+\)/g, '$1')
    .split(/\r?\n/)
    .map((s) =>
      s
        .replace(/(^|\s)#[\p{L}\p{N}_/-]+/gu, ' ')
        .replace(/^\s*(?:[-+*>]|#+)\s*(?:\[[xX ]\]\s*)?/, '')
        .replace(/[*_\x60~]/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .map(row)
  return {
    body: note.body,
    folder: row(note.folder),
    title: row(note.title),
    labels: labels.map(row),
    lines,
    draft: writing.test(normalize([note.title, note.folder, ...labels].join(' '))),
  }
}
const cache = new WeakMap<Note, ReturnType<typeof inspect>>()
function index(note: Note) {
  const prior = cache.get(note)
  if (
    prior &&
    prior.body === note.body &&
    prior.title.text === note.title &&
    prior.folder.text === note.folder
  )
    return prior
  const entry = inspect(note)
  cache.set(note, entry)
  return entry
}

function snippet(text: string, terms: string[]) {
  if (text.length <= 168) return text
  if (!terms.length) return text.slice(0, 164).trim() + '…'
  let at = 0
  for (const match of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    if (tokens(match[0]).some((t) => terms.includes(t) || terms.some((q) => near(q, t)))) {
      at = match.index
      break
    }
  }
  const start = Math.max(0, Math.min(at - 42, text.length - 164))
  return (
    (start ? '…' : '') +
    text.slice(start, start + 164).trim() +
    (start + 164 < text.length ? '…' : '')
  )
}

/** Recent ids are supplied most recent first. They can break a tie, never
 * satisfy an unrelated topic. Only the current notebook is considered. */
export function recall(notes: Note[], input: string, recentIds: string[] = []): RecallMatch[] {
  const phrase = utterance(input)
  const terms = topic(phrase)
  const requiredTags = tags(input)
  const spokenTag = phrase.match(/\btagged (?:with )?(.+)$/)?.[1]
  const wantsWriting = writing.test(phrase)
  const recent = new Map([...new Set(recentIds)].map((id, i) => [id, i]))
  const hits = new Map<string, { score: number; item: RecallMatch }>()
  const partial = new Set<string>()
  const expandable = new Set<string>()
  const required = Math.ceil(terms.length * 0.75)
  for (const note of notes) {
    const info = index(note)
    if (!requiredTags.every((tag) => info.labels.some((r) => r.text === tag))) continue
    if (
      spokenTag &&
      !requiredTags.length &&
      !info.labels.some((r) => normalize(r.text) === spokenTag)
    )
      continue
    const position = recent.get(note.id)
    const recentWeight = position == null ? 0 : 3 / (1 + position * 0.5)
    const kind = wantsWriting && info.draft ? 8 : 0
    const base = recentWeight + kind
    const first = info.lines[0]?.text ?? ''
    if (!terms.length) {
      if (
        !phrase ||
        (wantsWriting && !info.draft) ||
        (position === undefined && recentWork.test(phrase))
      )
        continue
      hits.set(note.id, {
        score: base,
        item: {
          note,
          reason: recentWeight ? 'Recently opened' : kind ? 'Writing' : 'In this notebook',
          excerpt: snippet(first, []),
        },
      })
      continue
    }
    const weights = terms.map(() => 0)
    let bestLine = first,
      bestLineScore = 0
    let label = '',
      approx = false
    function check(r: Row, weight: number) {
      let count = 0
      terms.forEach((term, i) => {
        const exact = r.words.has(term)
        if (!exact && !(term.length >= 5 && [...r.words].some((t) => near(term, t)))) return
        count += exact ? 1 : 0.72
        const points = weight * (exact ? 1 : 0.7)
        if (points > weights[i]) {
          weights[i] = points
          if (!exact) approx = true
        }
      })
      return count
    }
    const inTitle = check(info.title, 9) > 0
    for (const tag of info.labels) if (check(tag, 6) > 0 && !label) label = tag.text
    check(info.folder, 3)
    for (const line of info.lines) {
      const score = check(line, 4)
      if (score > bestLineScore) {
        bestLineScore = score
        bestLine = line.text
      }
    }
    const coverage = weights.filter(Boolean).length
    if (terms.some((t, i) => /^\d+$/.test(t) && !weights[i])) continue
    if (coverage < required) {
      if (coverage) partial.add(note.id)
      if (coverage || kind) expandable.add(note.id)
      continue
    }
    const score = weights.reduce((a, b) => a + b, 0) + base + bestLineScore * 1.2
    const source = inTitle ? 'Title' : label ? '#' + label : bestLineScore ? 'Note text' : 'Folder'
    const reason = [
      source,
      approx ? 'Similar spelling' : '',
      kind ? 'Writing' : '',
      recentWeight ? 'Recently opened' : '',
    ]
      .filter(Boolean)
      .join(' · ')
    hits.set(note.id, { score, item: { note, reason, excerpt: snippet(bestLine, terms) } })
  }
  if (expandable.size && hits.size < 8) {
    // Explore a single hop from the strongest evidence. A shared generic tag
    // or similar prose alone never brings a second page into a voice result.
    const seeds = [...hits.values()].sort((a, b) => b.score - a.score).slice(0, 3)
    for (const { item } of seeds) {
      for (const edge of related(item.note, notes)) {
        const n = edge.note
        if (edge.score < 8 || hits.has(n.id) || !expandable.has(n.id)) continue
        const info = index(n)
        const reason = 'Linked with “' + item.note.title + '”'
        const score =
          (wantsWriting && info.draft ? 3 : 1) +
          (recent.has(n.id) ? 1 : 0) +
          (partial.has(n.id) ? 1 : 0)
        hits.set(n.id, {
          score,
          item: { note: n, reason, excerpt: snippet(info.lines[0]?.text ?? '', terms) },
        })
      }
    }
  }
  return [...hits.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((v) => v.item)
}

const ordinals = 'first second third fourth fifth sixth seventh eighth ninth tenth'.split(' ')
const cardinals = 'one two three four five six seven eight nine ten'.split(' ')

/** Resolve only the choices actually shown. Never guess between repeated titles. */
export function chooseMatch(matches: Note[], input: string): number | undefined {
  if (!matches.length) return
  const selection = utterance(input)
    .replace(
      /^(?:i (?:want|choose|pick|would like)|id like|go (?:with|for)|open(?: up)?|select|choose|pick|edit|resume|continue(?: working on)?|work on|take me to|show(?: me)?|use|read|try) /,
      '',
    )
    .replace(/^(?:the|that) /, '')
    .replace(/ instead$/, '')
  const answer = selection
    .replace(/^(?:(?:option|choice|result|note) )?(?:number )?/, '')
    .replace(/ (?:one|option|result|note|draft|post)$/, '')
  if (!answer) return
  if (answer === 'last' || answer === 'final') return matches.length - 1
  if (answer === 'second to last' || answer === 'penultimate')
    return matches.length > 1 ? matches.length - 2 : undefined
  const number = answer.match(/^(\d+)(?:st|nd|rd|th)?$/)
  const position = number
    ? Number(number[1]) - 1
    : Math.max(cardinals.indexOf(answer), ordinals.indexOf(answer))
  if (number || position >= 0)
    return position >= 0 && position < matches.length ? position : undefined
  const title = selection.replace(/^(?:one )?(?:called|titled|about) /, '')
  const exact = matches.map((n) => normalize(n.title).replace(/^the /, ''))
  if (exact.includes(title))
    return exact.indexOf(title) === exact.lastIndexOf(title) ? exact.indexOf(title) : undefined
  if (lookup.test(title) || question.test(title)) return
  const terms = tokens(title)
  if (!terms.length || (terms.length === 1 && terms[0].length < 3)) return
  const found = matches
    .map((n, i) => (terms.every((t) => index(n).title.words.has(t)) ? i : -1))
    .filter((i) => i >= 0)
  if (found.length === 1) return found[0]
}
