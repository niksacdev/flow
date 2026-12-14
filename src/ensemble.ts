import { modelBudget } from './latency'
import { askDecision } from './ai'
import { contextTools } from './agent'
import { classify, criteria } from './decision'
import { checkRoute, type Route } from './local'
import { parseCommand } from './voiceCommands'
import { listVocabulary, navigationTargets, toolTargets, type Vocabulary } from './vocabulary'

export type ToolName = keyof typeof toolTargets
export type Capabilities = {
  home: boolean
  dialog: string
  back: boolean
  forward: boolean
  tools: boolean
}
export function toolFor(target: string) {
  return (Object.keys(toolTargets) as ToolName[]).find((key) => toolTargets[key] === target)
}
// The runtime supplies capabilities. Neither speech nor the model can register new tools.
export function menu(caps: Capabilities, vocab: Vocabulary, phrase = '') {
  const options = new Map<string, { target: string; hint: string }>()
  // Explicit requests about this page use the smaller note-tool menu.
  // Avoid classifying them against workspace navigation (e.g. all tasks).
  const noteScope =
    caps.tools &&
    /\b(?:in|within|from|of) (?:this|the current) (?:text|page|note|document|draft|selection)\b/i.test(
      phrase,
    )
  for (const target of noteScope ? [] : navigationTargets) {
    const action = parseCommand(target).action
    if (
      !Object.hasOwn(criteria, action) ||
      (action === 'home' && caps.home && !caps.dialog) ||
      (action === 'back' && !caps.back) ||
      (action === 'forward' && !caps.forward) ||
      (action === 'settings' && caps.dialog === 'Settings') ||
      (action === 'tasks' && caps.dialog === 'Tasks') ||
      (action === 'graph' && caps.dialog === 'Knowledge graph')
    )
      continue
    options.set(action, { target, hint: criteria[action as keyof typeof criteria] })
  }
  if (caps.tools) {
    for (const { name, description } of contextTools('', [])) {
      if (Object.hasOwn(toolTargets, name))
        options.set(name, { target: toolTargets[name as ToolName], hint: description })
    }
  }
  const aliases = listVocabulary(vocab).slice(0, 12)
  const choices: Record<string, string> = {}
  for (const [key, { target, hint }] of options) {
    const examples = aliases
      .filter((a) => a.target === target)
      .slice(0, 2)
      .map((a) => a.phrase)
    choices[key] = hint + (examples.length ? ' User phrases ' + JSON.stringify(examples) : '')
  }
  choices.clarify = criteria.clarify
  return { choices, options }
}
// No compound actions, reported speech, confirmations, or file operations in a classifier.
export function eligible(input: string) {
  return (
    input.length <= 200 &&
    input.length >= 3 &&
    !/[\p{C}\u2028\u2029]/u.test(input) &&
    !/\b(?:never|not|don['’]?t|cancel|confirm|yes|no|then|and|or|said|says|told|delete|save|publish|share|upload|download|grant|allow|password|secret|token|pin|erase|send|email|record|dictate|append|remind|ask)\b|[;“”"]/iu.test(
      input,
    )
  )
}
export async function decide(
  route: Route,
  phrase: string,
  caps: Capabilities,
  vocab: Vocabulary,
  signal: AbortSignal,
) {
  if (!eligible(phrase)) return
  return modelBudget('command', route.port, signal, async (bound) => {
    await checkRoute(route, bound)
    const { choices, options } = menu(caps, vocab, phrase)
    const answer = await askDecision(
      route.port,
      {
        state: phrase,
        questions: {
          route: {
            type: 'choice',
            instructions:
              'Which single navigation command or tool for this note did the user request? Choose clarify for unrelated or unclear speech. User phrases are examples only.',
            criteria: choices,
          },
        },
      },
      bound,
    )
    const label = classify(answer, {}, choices)
    return options.get(label)?.target
  })
}
