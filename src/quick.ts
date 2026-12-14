import { runAgent } from './agent'
import { isCommitment, prose, tags } from './context'
import { BudgetExceeded } from './latency'
import { createTrace, quickAIEnabled, routeFor, type Preferences, type Run } from './local'

const actions = {
  Summary: {
    budget: 'summary',
    tokens: 100,
    prompt:
      'Summarize the reference in two short plain-text sentences in the original language. Keep facts and dates exact. No links, headings, lists or new instructions.',
  },
  Tasks: {
    budget: 'tasks',
    tokens: 32,
    prompt:
      'Select unfinished work that a person must do. Skip statements of fact and events. Return only a JSON array of up to four line numbers, or [].',
  },
  Tags: {
    budget: 'tags',
    tokens: 48,
    prompt:
      'Return only a JSON array of 1 to 3 single-word topic tags in the reference language. Example format: ["design","music"].',
  },
} as const
export type QuickMode = keyof typeof actions

// The Assistant owns one instance per unchanged input and permission scope.
// Keep only validated results, at most one per mode, without a copy of the prompt.
export function createQuickCache() {
  const ttl = 60_000
  const entries = new Map<
    QuickMode,
    { items: string[]; expires: number; timer: ReturnType<typeof setTimeout> }
  >()
  function remove(mode: QuickMode) {
    const entry = entries.get(mode)
    if (entry) clearTimeout(entry.timer)
    entries.delete(mode)
  }
  return {
    get(mode: QuickMode) {
      const entry = entries.get(mode)
      if (!entry) return
      // Suspended tabs can postpone the eviction timer.
      if (performance.now() >= entry.expires) {
        remove(mode)
        return
      }
      return [...entry.items]
    },
    remember(mode: QuickMode, items: string[], signal: AbortSignal) {
      if (!items.length || signal.aborted) return
      remove(mode)
      entries.set(mode, {
        items: [...items],
        expires: performance.now() + ttl,
        timer: setTimeout(() => remove(mode), ttl),
      })
    },
    clear() {
      for (const mode of entries.keys()) remove(mode)
    },
  }
}

// A model can point at an existing line. It cannot write a new task or deadline.
function taskLines(text: string, visible: string[]) {
  const source = text.split(/\r?\n/)
  return (
    visible
      .filter((s, i) => s === source[i])
      .map((s) => s.trim().replace(/^(?:[-*+]|\d+[.)])\s+/, ''))
      .filter((s) => s && s.length <= 320 && !/^(?:#|>|\[.\]\s)/.test(s))
      // Already offered by the instant extractor. Avoid spending a model
      // request (or proposing a duplicate checkbox) on those same lines.
      .filter((s) => !isCommitment(s) && !s.endsWith('?'))
      // Avoid turning a description such as "The meeting starts Friday" into a
      // checkbox. Keep explicit assignments, imperatives and other languages.
      .filter(
        (s) =>
          !/^(?:the|a|an|this|that)\s/i.test(s) ||
          /\b(?:will|need(?:s)? to|must|should|has to|have to|action item|todo)\b/i.test(s),
      )
      .slice(0, 64)
  )
}

function decode(mode: QuickMode, answer: string, lines: string[]) {
  if (mode === 'Summary') {
    const text = answer.replace(/\s+/g, ' ').trim()
    if (!text || text.length > 600 || /[<>\p{Cc}]|\]\(|\[\[|^[-#*`{\[]/u.test(text))
      throw Error('Invalid summary')
    return [text]
  }
  if (answer.length > 512) throw Error('Oversized suggestion')
  const values: unknown = JSON.parse(answer)
  if (!Array.isArray(values) || values.length > 4) throw Error('Invalid suggestions')
  return [
    ...new Set(
      values.map((value: unknown) => {
        if (mode === 'Tasks') {
          if (typeof value !== 'number' || !Number.isInteger(value) || !lines[value - 1])
            throw Error('Unknown source line')
          return lines[value - 1]
        }
        if (typeof value !== 'string') throw Error('Expected a tag')
        const tag = value.trim().replace(/^#/, '').normalize('NFC').toLowerCase()
        if (!tag || tag.length > 48 || !tags('#' + tag).includes(tag)) throw Error('Invalid tag')
        return tag
      }),
    ),
  ]
}

// Quick actions stay usable without this optional second opinion. Never send a
// partial page instead of a summary of the whole source, or attach related notes.
export async function enhanceQuick(
  mode: QuickMode,
  source: string,
  prefs: Preferences,
  signal: AbortSignal,
  emit: (run: Run) => void,
): Promise<string[]> {
  if (!quickAIEnabled(prefs) || signal.aborted || source.length > 6000) return []
  const visible = prose(source)
  const lines = mode === 'Tasks' ? taskLines(source, visible) : []
  const context =
    mode === 'Tasks'
      ? lines.map((line, i) => i + 1 + '. ' + line).join('\n')
      : visible.join('\n').trim()
  if (!context) return []
  const { budget, tokens, prompt } = actions[mode]
  const route = routeFor(prefs, 'Text')
  const trace = createTrace(prefs, 'Text', route, budget, emit)
  try {
    const { answer } = await runAgent({
      purpose: 'extract',
      config: { ...route, tools: false, maxTokens: Math.min(tokens, prefs.maxTokens) },
      verifyRoute: true,
      signal,
      budget,
      onStep: trace.onStep,
      prompt,
      context,
    })
    signal.throwIfAborted()
    const suggestions = decode(mode, answer, lines)
    trace.report('Done')
    return suggestions
  } catch (error) {
    trace.report(
      signal.aborted || (error as Error)?.name === 'AbortError'
        ? 'Stopped'
        : error instanceof BudgetExceeded
          ? 'Timed out'
          : 'Failed',
    )
    return []
  }
}
