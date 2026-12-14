import { prose } from './context'

export type StudyCard = { front: string; back: string }
const question = /^(?:q|question):\s*(.+)$/i
const answer = /^(?:a|answer):\s*(.+)$/i
const definition = /^(.{1,96}?)(?:\s*::\s*|:\s+|\s+[=–—-]\s+)(\S.*)$/
const link = /\b(?:[a-z][\w+.-]*:\/\/|www\.|[\w-]+\.[a-z]{2,}\b|(?:mailto|data|file|javascript):)/i

// Use whole visible lines only. Dropping a hidden span from a pair could
// accidentally change the meaning of an answer.
function visibleLine(line: string, source: string) {
  if (
    line !== source ||
    line.length > 720 ||
    /^(?: {4}|\t)/.test(line) ||
    link.test(line) ||
    /[<>\x60]|\[\[|\]\s*[(\[]|~~/.test(line)
  )
    return ''
  const text = line.trim().replace(/^(?:[-+*]|\d+[.)])\s+/, '')
  if (/^(?:#|\[|!\[|---)/.test(text)) return ''
  return text
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, '$1$2')
    .replace(/(?<!\w)([*_])(\S(?:.*?\S)?)\1(?!\w)/g, '$2')
    .trim()
}

// Cards are literal excerpts. No model, vault lookup or persistent cache.
export function studyCards(text: string): StudyCard[] {
  let sample = text.slice(0, 6000)
  if (text.length > sample.length && text[sample.length] !== '\n')
    sample = sample.slice(0, sample.lastIndexOf('\n') + 1)
  if (!/[:=–—]| - /.test(sample)) return []
  if (/^\uFEFF?---[ \t]*(?:\r?\n|$)/.test(sample) && !/\n(?:---|\.\.\.)[ \t]*\r?$/m.test(sample))
    return []
  const source = sample.split(/\r?\n/)
  const lines = prose(sample).map((line, i) => visibleLine(line, source[i]))
  const cards: StudyCard[] = []
  function add(front: string, back: string) {
    front = front.trim()
    back = back.trim()
    if (!front || !back || front.length > 160 || back.length > 500) return
    if (!cards.some((c) => c.front === front && c.back === back)) cards.push({ front, back })
  }
  for (let i = 0; i < lines.length && cards.length < 20; i++) {
    const line = lines[i]
    if (!line) continue
    const q = question.exec(line)
    if (q) {
      const inline = /^(.+?)\s+(?:a|answer):\s*(.+)$/i.exec(q[1])
      if (inline) add(inline[1], inline[2])
      else {
        const a = answer.exec(lines[i + 1] ?? '')
        if (a) add(q[1], a[1])
      }
      continue
    }
    if (
      /^(?:a|answer|q|question|todo|task|action(?: item)?|reminder|title|tags?|source|url):/i.test(
        line,
      )
    )
      continue
    const pair = definition.exec(line)
    if (pair && /\p{L}/u.test(pair[1])) add(pair[1], pair[2])
  }
  return cards
}
