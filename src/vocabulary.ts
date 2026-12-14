import { parseCommand } from './voiceCommands.ts'

// Only phrases deliberately taught by the user live here, newest acceptance
// first. Array order gives recency without keeping a timestamped activity log.
type Alias = { phrase: string; target: string; uses: number }
export type Vocabulary = Alias[]
type Suggestion = { target: string; learned: boolean; score: number; matched?: string }
const storageKey = 'dayleaf-command-vocabulary-v1'
const capacity = 64

// Only navigation uses built-in synonyms or approximate matching.
const seeds = {
  'open tasks': [
    'take me to my to dos',
    'show my tasks',
    'what is on my plate',
    "what's on my plate",
    'pull up my tasks',
    'take me to my task list',
    'pull up my to-do list',
    'what do i need to do',
    'pull up my task list',
    'bring up my checklist',
  ],
  'open graph': [
    'pull up the network',
    'show the network',
    'show the graph',
    'show my connections',
    'take me to the graph',
    'map my notes',
    'show me how my notes connect',
  ],
  'open settings': ['show settings', 'take me to preferences', 'open the control panel'],
  'open assistant': ['show assistant', 'bring up my helper', 'open the copilot'],
  'show notes': ['open notes', 'take me to my notes', 'bring up my notebook', 'list my pages'],
  'show commands': ['show help', 'what can you do', 'list voice shortcuts'],
  'open search': ['show search', 'bring up the finder', 'help me find a note'],
  'show sidebar': ['open sidebar', 'show the navigation rail', 'bring back the left panel'],
  'go home': ['take me home', 'back to the start', 'return home'],
  'go back': ['one step back', 'take me back', 'previous page'],
  'go forward': ['one step forward', 'take me forward', 'next page'],
  'focus mode': ['let me focus', 'quiet mode', 'hide distractions'],
}
export const navigationTargets: string[] = Object.keys(seeds)

// These destinations name an operation only. The UI must obtain confirmation
// and collect any arguments separately, scoped to the currently selected note.
export const toolTargets = {
  list_tasks: 'list tasks in this note',
  list_links: 'list links in this note',
  search_text: 'find text in this note',
  propose_change: 'suggest a change to this note',
} as const
const tools = new Set<string>(Object.values(toolTargets))
export const targets: string[] = [...navigationTargets, ...tools]
const allowed = new Set(targets)

const blocked = new Set(
  (
    'no not never dont wont cant cannot without cancel stop yes confirm approve decline first second third and or then ' +
    'nevermind dismiss remember forget profile memory vocabulary dictation ' +
    'password passcode pin secret token key credential account bank card address phone medical ssn private ' +
    'create new write edit add make dictate append capture rename move copy paste clear remove erase delete ' +
    'save publish post share send upload download export email mail call run execute install allow grant ' +
    'permission access enable disable record recording microphone mic audio speak read vault geek ' +
    'remind reminder tag star favorite favourite summarize summarise undo redo'
  ).split(' '),
)

function key(phrase: string) {
  return phrase
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, '')
    .replace(/['’]/g, '')
    .replace(/[- ]+/g, ' ')
    .trim()
}

function validTarget(phrase: string, target: string) {
  const id = key(phrase)
  return allowed.has(target) && (!tools.has(id) || id === target)
}

function alias(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.length > 80 || /[\p{C}\u2028\u2029]/u.test(raw)) return
  const phrase = raw
    .normalize('NFC')
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/^((?:hey )?(?:flow|day ?leaf)|please), +/i, '$1 ')
    .trim()
    .replace(/ +/g, ' ')
  if (phrase.length < 3 || phrase.length > 64 || !/^[\p{L}\p{M} '’-]+$/u.test(phrase)) return
  const id = key(phrase)
  // The conversation controller handles these before normal command parsing.
  if (/^(?:do it|(?:take|start) (?:a )?voice (?:note|memo))$/.test(id)) return
  const words = id.split(' ')
  if (words.length > 10 || words.some((w) => blocked.has(w)) || !/\p{L}/u.test(phrase)) return
  if (parseCommand(phrase).action !== 'unknown' || tokens(phrase).join('').length < 3) return
  return phrase
}

// Validation is also applied when loading or suggesting from untrusted data.
// Rebuild each record so extra fields can never become a transcript log.
export function listVocabulary(vocab: Vocabulary): Alias[] {
  if (!Array.isArray(vocab) || vocab.length > capacity) return []
  const list: Alias[] = []
  const seen = new Set<string>()
  for (const record of vocab) {
    const phrase = alias(record?.phrase)
    if (
      !phrase ||
      !validTarget(phrase, record.target) ||
      !Number.isSafeInteger(record.uses) ||
      record.uses < 1
    )
      continue
    const id = key(phrase)
    if (seen.has(id)) return []
    seen.add(id)
    list.push({ phrase, target: record.target, uses: record.uses })
  }
  return list
}

export function readVocabulary(): Vocabulary {
  try {
    const raw = localStorage.getItem(storageKey)
    return raw && raw.length <= 16384 ? listVocabulary(JSON.parse(raw)) : []
  } catch {
    return []
  }
}

export function saveVocabulary(vocab: Vocabulary): boolean {
  try {
    const entries = listVocabulary(vocab)
    if (entries.length !== vocab.length) return false
    if (entries.length) localStorage.setItem(storageKey, JSON.stringify(entries))
    else localStorage.removeItem(storageKey)
    return true
  } catch {
    return false
  }
}

export function forget(vocab: Vocabulary, phrase: string): Vocabulary {
  const id = key(phrase)
  return vocab.filter((item) => key(item.phrase) !== id)
}

// Called only for an explicit teaching or accepted "remember" correction.
// A rejected change keeps the same reference so the UI can explain it.
export function remember(vocab: Vocabulary, raw: string, target: string): Vocabulary {
  const phrase = alias(raw)
  if (!phrase || !validTarget(phrase, target)) return vocab
  const id = key(phrase)
  const prior = vocab.find((item) => key(item.phrase) === id)
  if (!prior && vocab.length >= capacity) return vocab
  const uses = prior?.target === target ? Math.min(Number.MAX_SAFE_INTEGER, prior.uses + 1) : 1
  return [{ phrase, target, uses }, ...forget(vocab, phrase)]
}

// One insertion, deletion, substitution or adjacent transposition. Short
// words carry direction ("to", "on", "off") and must agree exactly.
function oneEdit(a: string, b: string) {
  if (Math.max(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i)
  if (b.length > a.length) return b.slice(i + 1) === a.slice(i)
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  )
}

function tokens(phrase: string) {
  return key(phrase)
    .replace(/^(?:hey )?(?:flow|day ?leaf) /, '')
    .replace(/^(?:(?:can|could|would) you )?(?:please )?/, '')
    .replace(/ please$/, '')
    .replace(/\bto dos?\b/g, (word) => word.replace(' ', ''))
    .split(' ')
    .filter((w) => w !== 'the' && w !== 'my')
}

function similarity(a: string[], b: string[]) {
  if (!a.length || a.length !== b.length) return 0
  let edits = 0
  let letters = 0
  for (const [i, word] of a.entries()) {
    letters += Math.max(word.length, b[i].length)
    if (word !== b[i] && (++edits > 2 || !oneEdit(word, b[i]))) return 0
  }
  return letters ? 1 - edits / letters : 0
}

const builtins = Object.entries(seeds).flatMap(([target, phrases]) =>
  [target, ...phrases].map((phrase) => ({ target, words: tokens(phrase) })),
)

// The score is lexical similarity, never a probability or authorization.
// Repetition cannot override a tie. Calling suggest does not update memory.
export function suggest(vocab: Vocabulary, input: string): Suggestion | undefined {
  const phrase = alias(input)
  if (!phrase) return
  const learned = listVocabulary(vocab)
  const id = key(phrase)
  const exact = learned.find((row) => key(row.phrase) === id)
  if (exact) return { target: exact.target, learned: true, score: 1, matched: exact.phrase }
  const tool = phrase.toLowerCase()
  if (tools.has(tool)) return { target: tool, learned: false, score: 1 }
  const words = tokens(phrase)
  const scores = new Map<string, Suggestion>()
  function consider(target: string, match: string[], matched?: string) {
    const score = similarity(words, match)
    if (score > (scores.get(target)?.score ?? 0))
      scores.set(
        target,
        matched ? { target, learned: true, score, matched } : { target, learned: false, score },
      )
  }
  for (const row of learned) {
    if (!tools.has(row.target)) consider(row.target, tokens(row.phrase), row.phrase)
  }
  for (const row of builtins) consider(row.target, row.words)
  const [best, runnerUp] = [...scores.values()].sort((a, b) => b.score - a.score)
  if (!best || best.score < 0.8 || (runnerUp && best.score - runnerUp.score < 0.08)) return
  return best
}
