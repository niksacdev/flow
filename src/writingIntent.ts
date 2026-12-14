import { askDecision } from './ai'
import { prose } from './context'
import { classify } from './decision'
import { BudgetExceeded, modelBudget } from './latency'
import {
  checkRoute,
  createTrace,
  decisionRoute,
  quickAIEnabled,
  validRoute,
  type Preferences,
  type Run,
} from './local'
import type { WritingKind } from './writingContext'

const choices = {
  note: 'A quick idea, fact, list, study note or reminder.',
  journal: 'A private diary entry reflecting on personal experiences or feelings.',
  blog: 'A public-facing article, blog post or newsletter for readers.',
  clarify: 'The format is unclear, mixed, or this is a command.',
} satisfies Record<WritingKind | 'clarify', string>

// Bound parsing too. An incomplete YAML header must stay hidden even if its
// closing delimiter falls outside the window. Never resolve a link or add context.
export function excerpt(text: string, edge: 'start' | 'end' = 'start') {
  // Recent text can start inside a comment or code fence. Parse from the
  // beginning, or skip the suggestion if the draft is too large to scan.
  if (edge === 'end' && text.length > 32_000) return ''
  const source = edge === 'start' ? text.slice(0, 6000) : text
  // Optional suggestions can skip markup-heavy pages. Limit cases where many
  // unmatched openers would repeatedly scan the rest of a very long line.
  if (source.split('\n', 1025).length > 1024 || source.split(/<!--|\]\(/, 65).length > 64) return ''
  if (/^\uFEFF?---[ \t]*(?:\r?\n|$)/.test(source) && !/\n(?:---|\.\.\.)[ \t]*\r?$/m.test(source))
    return ''
  const visible = prose(source)
    .join('\n')
    .replace(/!?\[\[([^\[\]\n]+)\]\]/g, (_, link: string) => link.split('|').pop()!)
    .replace(/!?\[([^\[\]\n]*)\]\([^)\n]+\)/g, '$1')
    .trim()
  return edge === 'end'
    ? visible.slice(-320).replace(/^[\uDC00-\uDFFF]/, '')
    : visible.slice(0, 320).replace(/[\uD800-\uDBFF]$/, '')
}

// A reversible view suggestion only. The caller owns consent and any change
// of format. No command routing, tool calls, publication, or retained samples.
export async function writingIntent(
  text: string,
  config: Preferences,
  signal: AbortSignal,
  emit: (run: Run) => void,
): Promise<WritingKind | undefined> {
  const route = decisionRoute(config)
  if (!route || !validRoute(route) || !quickAIEnabled(config) || signal.aborted || !text) return
  let trace: ReturnType<typeof createTrace> | undefined
  try {
    const choice = await modelBudget('intent', route.port, signal, async (bound) => {
      const state = excerpt(text)
      if (!state) return
      trace = createTrace(config, 'Decision', route, 'intent', emit)
      await checkRoute(route, bound)
      const answer = await askDecision(
        route.port,
        {
          state,
          questions: {
            route: {
              type: 'choice',
              instructions: 'Which writing format fits this passage? Choose clarify if uncertain.',
              criteria: choices,
            },
          },
        },
        bound,
      )
      return classify(answer, {}, choices)
    })
    signal.throwIfAborted()
    trace?.report('Done')
    if (choice === 'note' || choice === 'blog' || choice === 'journal') return choice
  } catch (error) {
    trace?.report(
      signal.aborted || (error as Error)?.name === 'AbortError'
        ? 'Stopped'
        : error instanceof BudgetExceeded
          ? 'Timed out'
          : 'Failed',
    )
  }
}
