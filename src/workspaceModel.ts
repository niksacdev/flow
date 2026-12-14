import { runAgent } from './agent'
import { askDecision } from './ai'
import { classify } from './decision'
import { BudgetExceeded, modelBudget } from './latency'
import {
  checkRoute,
  createTrace,
  decisionRoute,
  quickAIEnabled,
  routeFor,
  validRoute,
  type Preferences,
  type Run,
} from './local'
import type { WritingKind } from './writingContext'
import { excerpt } from './writingIntent'
import { isTool, modelHints, toolIds, type Tool } from './workspaceRegistry'

export type WorkspaceTool = Tool
const choices = { ...modelHints, clarify: 'No clear need for one particular aid.' }

function parseSelection(answer: string): WorkspaceTool[] | undefined {
  if (answer.length > 64) throw Error('Oversized writing suggestion')
  const list: unknown = JSON.parse(answer)
  if (
    !Array.isArray(list) ||
    list.length > 2 ||
    !list.every(isTool) ||
    new Set(list).size !== list.length
  )
    throw Error('Invalid writing suggestion')
  return list.length ? list : undefined
}

// Return display hints only. No prompt, note or generated text can register or
// invoke a control. A configured d1 never falls through to a second model.
export async function suggestTools(
  text: string,
  kind: WritingKind,
  config: Preferences,
  signal: AbortSignal,
  emit: (run: Run) => void,
): Promise<WorkspaceTool[] | undefined> {
  if (signal.aborted || !quickAIEnabled(config)) return
  if (kind !== 'note' && kind !== 'journal' && kind !== 'blog') return
  const decision = decisionRoute(config)
  const route = decision ?? { ...routeFor(config, 'Text'), tools: false }
  if (!validRoute(route)) return
  const sample = excerpt(text, 'end')
  if (!sample) return

  const trace = createTrace(config, decision ? 'Decision' : 'Text', route, 'composition', emit)
  try {
    let selection: WorkspaceTool[] | undefined
    if (decision) {
      const choice = await modelBudget('composition', route.port, signal, async (bound) => {
        await checkRoute(route, bound)
        const answer = await askDecision(
          route.port,
          {
            state: sample,
            questions: {
              route: {
                type: 'choice',
                instructions:
                  'Which single writing aid fits this ' + kind + '? Choose clarify if unsure.',
                criteria: choices,
              },
            },
          },
          bound,
        )
        return classify(answer, {}, choices)
      })
      if (isTool(choice)) selection = [choice]
    } else {
      const { answer } = await runAgent({
        purpose: 'extract',
        config: {
          ...route,
          tools: false,
          temperature: 0,
          maxTokens: Math.min(32, config.maxTokens),
        },
        verifyRoute: true,
        budget: 'composition',
        signal,
        onStep: trace.onStep,
        prompt:
          'Suggest useful writing aids for this ' +
          kind +
          '. Return only a JSON array of up to two distinct names from ' +
          JSON.stringify(toolIds) +
          '. Return [] if unsure.',
        context: sample,
      })
      selection = parseSelection(answer)
    }
    signal.throwIfAborted()
    trace.report('Done')
    return selection
  } catch (error) {
    trace.report(
      signal.aborted || (error as Error)?.name === 'AbortError'
        ? 'Stopped'
        : error instanceof BudgetExceeded
          ? 'Timed out'
          : 'Failed',
    )
  }
}
