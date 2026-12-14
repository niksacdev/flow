import { prose, related, tags } from './context'
import type { Note } from './types'

export type WritingKind = 'note' | 'journal' | 'blog'
export type WritingTag = {
  value: string
  kind: 'topic' | 'place' | 'intent' | 'context'
  reason: string
}
type Style = 'Reflective' | 'Short & sharp' | 'Playful' | 'My own words'

const hashtag = /(?<![\p{L}\p{N}])#[\p{L}\p{M}\p{N}_/-]+/gu
const placeTag = /^(?:place|places|city|location)\//
const styleTag = /^(?:style|tone)\//

// A partial transcript or a very long page can end inside its frontmatter.
function visible(text: string) {
  const sample = text.slice(0, 6000)
  if (!sample) return ''
  if (/^\uFEFF?---\s*$/m.test(sample.split('\n', 1)[0]) && !/\n(?:---|\.\.\.)\s*$/m.test(sample))
    return ''
  return prose(sample).join('\n').trim()
}

// Most spoken drafts have no typed hashtags. Skip a second Markdown pass.
function labelsIn(content: string) {
  return content.includes('#') ? tags(content) : []
}

function plain(text: string) {
  return text
    .replace(/!?\[\[([^\[\]\n]+)\]\]/g, (_, t: string) => t.split('|').pop()!)
    .replace(/!?\[([^\[\]]*)\]\([^)]+\)/g, '$1')
    .replace(/(?:https?:\/\/|www\.)\S+|(?<!\S)\S+@\S+/gi, ' ')
    .replace(hashtag, ' ')
    .replace(/^[\s#>*+-]+|\*\*|__|~~/gm, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

const blogIntro =
  /^(?:(?:write|draft|start|create|make)(?: me)? (?:(?:an? |my )(?:new )?)?)?(?:blog post|newsletter|article|essay)\b/i
const journalIntro =
  /^(?:(?:write|start|add) (?:a |my )?)?(?:dear diary|journal entry|diary entry)\b/i

export function inferKind(text: string): WritingKind {
  const content = visible(text)
  const explicit = labelsIn(content)
  if (explicit.includes('blog') || blogIntro.test(content)) return 'blog'
  if (
    explicit.includes('journal') ||
    journalIntro.test(content) ||
    /^(?:today|yesterday|this (?:morning|evening))[,]? i\b/i.test(content)
  )
    return 'journal'
  return 'note'
}

function titleFor(content: string, text: string) {
  const heading = /^#[ \t]+([^\n]+)/m.exec(content)?.[1]
  let first = heading ? plain(heading) : text.split(/\n|[.!?。！？](?:\s|$)/, 1)[0]
  const intro = blogIntro.exec(first) || journalIntro.exec(first)
  if (intro)
    first = first.slice(intro[0].length).replace(/^[\s,:–—-]*(?:about |titled |called )?/i, '')
  const clause = first.split(/[,;–—]/, 1)[0]
  if (!heading && clause.trim().split(/\s+/).length >= 4) first = clause
  const short = first.trim().split(/\s+/).slice(0, 9).join(' ')
  return Array.from(short)
    .slice(0, 60)
    .join('')
    .trim()
    .replace(/^\p{Ll}/u, (c) => c.toUpperCase())
}

// This is a place *mentioned* in the draft. Do not consult device location,
// infer where the writer is or inherit a place from a neighboring page.
function mentionedPlace(text: string) {
  for (const match of text.matchAll(
    /\b(?:[Ii]n|[Nn]ear|[Aa]rrived at|[Tt]ravel(?:ed|led|ing|ling) to|[Ff]lew to) (\p{Lu}[\p{L}\p{M}-]{1,30}(?: \p{Lu}[\p{L}\p{M}-]{1,30}){0,2})(?![\p{L}\p{M}\p{N}_-])/gu,
  )) {
    const name = match[1]
    if (
      /^(?:January|February|March|April|May|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Spring|Summer|Fall|Winter|Notion|Obsidian|GitHub|Google|Markdown|AI|Liquid AI)\b/i.test(
        name,
      )
    )
      continue
    return { value: name.toLowerCase().replace(/ /g, '-'), reason: 'Mentioned “' + match[0] + '”' }
  }
}

function styleFor(text: string, labels: string[]): Style | undefined {
  const cue = labels.find((label) => styleTag.test(label))?.split('/')[1]
  if (cue === 'playful') return 'Playful'
  if (cue === 'reflective') return 'Reflective'
  if (cue === 'short' || cue === 'concise') return 'Short & sharp'
  if (cue === 'original') return 'My own words'
  if (/\bI (?:remember|noticed|wonder|realized|learned)\b/i.test(text)) return 'Reflective'
  if ((text.match(/[!?]+(?:\s|$)/g) || []).length >= 2 && text.includes('!')) return 'Playful'
  const lines = text.split(/[.!?\n]+/).filter((s) => s.trim())
  if (lines.length >= 3 && lines.every((s) => s.trim().split(/\s+/).length <= 8))
    return 'Short & sharp'
}

// The existing graph owns a weak index of unchanged notes. Reuse only small
// derived features from its top matches, never a cache of capture requests.
const cues = new WeakMap<Note, { body: string; labels: string[]; style?: Style }>()
function noteCues(note: Note) {
  const old = cues.get(note)
  if (old?.body === note.body) return old
  const content = visible(note.body)
  const labels = labelsIn(content).slice(0, 24)
  const entry = { body: note.body, labels, style: styleFor(plain(content), labels) }
  cues.set(note, entry)
  return entry
}

// Pass [] for the immediate path. Defer vault ranking until the draft settles.
export function writingContext(text: string, kind: WritingKind, notes: Note[]) {
  const content = visible(text)
  const intent: WritingTag = {
    value: kind,
    kind: 'intent',
    reason: kind === 'blog' ? 'Blog post' : kind === 'journal' ? 'Journal entry' : 'Note',
  }
  if (!content) return { title: '', tags: [intent], related: [], style: undefined }
  const readable = plain(content)
  const title = titleFor(content, readable)
  const labels = labelsIn(content)
  const suggestions = [intent]
  function add(value: string, kind: WritingTag['kind'], reason: string) {
    const slug = value.normalize('NFC').toLowerCase()
    if (
      !slug ||
      /^\d+$/.test(slug) ||
      slug.length > 48 ||
      suggestions.length >= 5 ||
      suggestions.some((s) => s.value === slug)
    )
      return
    // Each source is a parsed tag, a word or a hyphenated place.
    suggestions.push({ value: slug, kind, reason })
  }
  const place = mentionedPlace(readable)
  if (place) add(place.value, 'place', place.reason)
  for (const label of labels.slice(0, 5)) {
    if (!styleTag.test(label))
      add(label, placeTag.test(label) ? 'place' : 'topic', 'Tagged in your draft')
  }

  const draft: Note = { id: '\0capture', title: '', folder: '', icon: '', body: content }
  const matches = content && notes.length ? related(draft, notes).slice(0, 3) : []
  const terms =
    readable
      .normalize('NFC')
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) || []
  const words = ' ' + terms.join(' ') + ' '
  let style = styleFor(readable, labels)
  const neighbors = matches.map(({ note, reasons }) => {
    const features = noteCues(note)
    style ??= features.style
    for (const label of features.labels) {
      // The current draft must itself mention the topic. A post must not
      // silently acquire private labels from an otherwise related page.
      if (
        placeTag.test(label) ||
        styleTag.test(label) ||
        /^(?:note|blog|draft|journal)$/.test(label)
      )
        continue
      if (words.includes(' ' + label.replace(/[-_/]+/g, ' ') + ' ')) {
        add(label, 'context', 'Also tagged in “' + note.title.slice(0, 60) + '”')
      }
    }
    return { id: note.id, title: note.title, reason: reasons[0].slice(0, 100) }
  })
  const counts = new Map<string, number>()
  for (const word of terms) {
    if (
      word.length < 4 ||
      /^(?:about|after|again|been|before|could|from|have|into|just|like|more|that|their|there|these|they|this|today|were|what|when|which|with|would|your)$/.test(
        word,
      )
    )
      continue
    counts.set(word, (counts.get(word) || 0) + 1)
  }
  for (const [word, n] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 4)) {
    if (n > 1) add(word, 'topic', 'Repeated in your draft')
  }
  return { title, tags: suggestions, related: neighbors, style }
}
