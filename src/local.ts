import { defaultAI, type AIConfig } from './ai'
import { readyMode } from './desktopSession.ts'
import type { AgentStep } from './agent'
import type { BudgetKey } from './latency'
export { checkRoute } from './ai'

export const features = ['Text', 'Vision', 'Audio', 'Video'] as const
export type Feature = (typeof features)[number]
export type Route = { model: string; port: number; tools: boolean }
export type Preferences = {
  // undefined inherits the launcher's ensemble choice, null disables it locally.
  decision?: Route | null
  quickAI?: boolean
  routes: Partial<Record<Feature, Route>>
  geek: boolean
  video: 'frames' | 'native'
  temperature: number
  maxTokens: number
  maxSteps: number
}
export const preferenceKey = 'dayleaf-model-preferences-v1'
export const defaults: Preferences = {
  routes: {},
  geek: false,
  video: 'frames',
  temperature: 0,
  maxTokens: 1024,
  maxSteps: 4,
}

export const defaultDecision = { model: 'd1-2b', port: 8087, tools: false }
export function quickAIEnabled(p: Preferences) {
  if (p.quickAI !== undefined) return p.quickAI
  const mode = readyMode()
  if (mode) return mode !== 'off'
  return (
    typeof document !== 'undefined' &&
    !!document.querySelector('meta[name="dayleaf-local-ai"][content="enabled"]')
  )
}
export function decisionRoute(p: Preferences) {
  if (p.decision !== undefined) return p.decision
  const mode = readyMode()
  if (mode) return mode === 'ensemble' ? defaultDecision : null
  return typeof document !== 'undefined' &&
    document.querySelector('meta[name="dayleaf-ensemble"][content="enabled"]')
    ? defaultDecision
    : null
}
export function routeFor(p: Preferences, feature: Feature): AIConfig {
  const route = p.routes[feature] || { ...defaultAI, tools: true }
  return {
    ...route,
    video: p.video,
    temperature: p.temperature,
    maxTokens: p.maxTokens,
    maxSteps: p.maxSteps,
  }
}
export function mediaType(file?: Pick<File, 'type'>): Feature {
  if (!file) return 'Text'
  if (file.type.startsWith('image/')) return 'Vision'
  if (file.type.startsWith('video/')) return 'Video'
  if (file.type.startsWith('audio/')) return 'Audio'
  throw Error('Choose an image, video or audio file with a recognized format.')
}
export function validRoute(r: Route) {
  return (
    !!r &&
    typeof r.model === 'string' &&
    r.model.trim().length > 0 &&
    r.model.length <= 255 &&
    !/[\u0000-\u001f]/.test(r.model) &&
    typeof r.tools === 'boolean' &&
    Number.isInteger(r.port) &&
    r.port >= 1024 &&
    r.port <= 65535
  )
}
export function readPreferences(): Preferences {
  try {
    const p = JSON.parse(localStorage.getItem(preferenceKey) || 'null')
    if (!p) return defaults
    const routes: Preferences['routes'] = {}
    for (const f of features) {
      const route = p.routes?.[f]
      if (!route) continue
      if (!validRoute(route)) throw new Error('Invalid preferences')
      routes[f] = { model: route.model.trim(), port: route.port, tools: route.tools }
    }
    const within = (v: number, min: number, max: number, fallback: number) =>
      Number.isFinite(v) && v >= min && v <= max ? v : fallback
    return {
      routes,
      quickAI: typeof p.quickAI === 'boolean' ? p.quickAI : undefined,
      decision:
        p.decision === undefined
          ? undefined
          : validRoute(p.decision)
            ? { model: p.decision.model.trim(), port: p.decision.port, tools: false }
            : null,
      geek: p.geek === true,
      video: p.video === 'native' ? 'native' : 'frames',
      temperature: within(p.temperature, 0, 2, 0),
      maxTokens: Math.round(within(p.maxTokens, 1, 4096, 1024)),
      maxSteps: Math.round(within(p.maxSteps, 1, 8, 4)),
    }
  } catch {
    return defaults
  }
}
export type Run = {
  id: string
  started: number
  duration: number
  status: 'Running' | 'Done' | 'Stopped' | 'Failed' | 'Timed out'
  budget: BudgetKey
  feature: Feature | 'Decision'
  model: string
  port: number
  steps: AgentStep[]
}

export function createTrace(
  config: Pick<Preferences, 'geek'>,
  feature: Run['feature'],
  route: Pick<Route, 'model' | 'port'>,
  budget: BudgetKey,
  emit: (run: Run) => void,
) {
  const steps: AgentStep[] = []
  const id = config.geek ? crypto.randomUUID() : ''
  const started = Date.now()
  const start = performance.now()
  let finished = false
  function report(status: Run['status']) {
    if (!id || finished) return
    finished = status !== 'Running'
    emit({
      id,
      feature,
      budget,
      model: route.model,
      port: route.port,
      status,
      started,
      duration: performance.now() - start,
      steps: [...steps],
    })
  }
  report('Running')
  return {
    report,
    onStep(step: AgentStep) {
      if (!id || finished) return
      steps.push(step)
      report('Running')
    },
  }
}
export function total(
  steps: AgentStep[],
  key: 'promptTokens' | 'completionTokens' | 'totalTokens' | 'promptMs' | 'generationMs',
) {
  if (
    !steps.length ||
    !steps.every((s) => typeof s[key] === 'number' && Number.isFinite(s[key]) && s[key]! >= 0)
  )
    return undefined
  return steps.reduce((t, s) => t + s[key]!, 0)
}
export function totals(steps: AgentStep[]) {
  const prompt = total(steps, 'promptTokens'),
    completion = total(steps, 'completionTokens')
  const tokens =
    total(steps, 'totalTokens') ??
    (prompt !== undefined && completion !== undefined ? prompt + completion : undefined)
  const ms = total(steps, 'generationMs')
  const speed =
    ms && completion !== undefined
      ? (completion * 1000) / ms
      : steps.length === 1
        ? steps[0].tokensPerSecond
        : undefined
  return { prompt, completion, tokens, speed, tools: steps.flatMap((s) => s.tools) }
}
