// Shared by the offline comparison and the opt-in command suggestion path.
// The baseline uses navigation destinations. A classification grants no permission.
export const criteria = Object.freeze({
  tasks: 'Open the task list',
  graph: 'Show the network of note connections',
  settings: 'Open workspace preferences',
  assistant: 'Show the AI assistant panel',
  notes: 'List all notes',
  help: 'List available voice commands',
  search: 'Open the search panel',
  sidebar: 'Reveal the navigation sidebar',
  home: 'Go to the home page',
  back: 'Go back one page in history',
  forward: 'Go forward one page in history',
  focus: 'Enter distraction-free writing mode',
  clarify: 'Anything else, including dictation, ambiguity, negation or multiple requests',
})

export function decisionPrompt(state: string): string {
  return JSON.stringify({
    state,
    questions: {
      route: {
        type: 'choice',
        instructions:
          'Which single navigation command does the speaker request? Choose clarify if there is no single clear request.',
        criteria,
      },
    },
  })
}

function valid(p: unknown): p is number {
  return typeof p === 'number' && Number.isFinite(p) && p >= 0 && p <= 1
}

function distribution(
  value: unknown,
  criteria: Record<string, string>,
): value is Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const probs = value as Record<string, unknown>
  return (
    Object.keys(probs).length === Object.keys(criteria).length &&
    Object.keys(criteria).every((k) => Object.hasOwn(probs, k) && valid(probs[k]))
  )
}

const defaultChoices = criteria
export function classify(
  input: unknown,
  options?: { minimum?: number; margin?: number },
): keyof typeof criteria
export function classify(
  input: unknown,
  options: { minimum?: number; margin?: number },
  choices: Record<string, string>,
): string
export function classify(
  input: unknown,
  { minimum = 0.8, margin = 0.1 } = {},
  criteria: Record<string, string> = defaultChoices,
): string {
  const answer = input as { type?: unknown; choice?: unknown; probabilities?: unknown } | null
  const probabilities = answer?.probabilities
  if (!valid(minimum) || !valid(margin)) throw Error('Invalid d1 thresholds.')
  if (
    answer?.type !== 'choice' ||
    typeof answer.choice !== 'string' ||
    !Object.hasOwn(criteria, answer.choice) ||
    !distribution(probabilities, criteria) ||
    Math.abs(Object.values(probabilities).reduce((a, b) => a + b, 0) - 1) > 0.001
  )
    throw Error('Invalid d1 choice probabilities.')
  const [top, next] = Object.values(probabilities).sort((a, b) => b - a)
  if (probabilities[answer.choice] !== top) throw Error('Inconsistent d1 choice.')
  return top < minimum || top === next || top - next < margin
    ? 'clarify'
    : (answer.choice as keyof typeof criteria)
}
