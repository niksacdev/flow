import { answerText, checkedNumber, defaultAI, localSession, type LocalInput } from './ai.ts'
import { tasks } from './context.ts'
import { budgetForMedia, checkBudget, modelBudget, type BudgetKey } from './latency.ts'

export type AgentStep = {
  index: number
  model: string
  elapsedMs: number
  // Includes model discovery and media preparation, up to the first
  // nonblank streamed text. Omitted when there was no preview.
  firstTextMs?: number
  promptTokens?: number
  completionTokens?: number
  totalTokens?: number
  promptMs?: number
  generationMs?: number
  tokensPerSecond?: number
  finishReason: string
  tools: { name: string; elapsedMs: number }[]
}

export type AgentResult = { answer: string; proposals: string[]; steps: AgentStep[] }

// These functions are supplied by the application, never discovered or loaded
// from model text. An adapter must independently authorize its own data access.
export type ExternalTool = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  execute: (args: Record<string, unknown>, signal: AbortSignal) => Promise<string>
}

export type AgentInput = LocalInput & {
  budget?: BudgetKey
  // Conversation may explain a follow-up. It is never evidence for a note tool.
  previousExchange?: string
  // A confirmed action permits one invocation, followed by a text-only turn.
  onlyTool?: string
  externalTools?: ExternalTool[]
  onStep?: (step: AgentStep) => void
}

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const safeName = (name: string) =>
  /^[A-Za-z_][a-zA-Z0-9_-]{0,63}$/.test(name) &&
  !['__proto__', 'prototype', 'constructor'].includes(name)

function schema(properties: Record<string, unknown> = {}) {
  return {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  }
}

export function contextTools(context: string, proposals: string[]): ExternalTool[] {
  return [
    {
      name: 'list_tasks',
      description: 'List Markdown checkbox tasks in selected text, with completion status.',
      inputSchema: schema(),
      async execute() {
        const items = tasks({ id: 'scope', body: context, title: '', folder: '', icon: '' })
        const group = (status: boolean) =>
          items
            .filter((item) => item.done === status)
            .slice(0, 20)
            .map(({ text, line, due }) => ({ text, line: line + 1, due }))
        return JSON.stringify({ count: items.length, open: group(false), completed: group(true) })
      },
    },
    {
      name: 'list_links',
      description: 'List wiki and Markdown links as text without opening them.',
      inputSchema: schema(),
      async execute() {
        const links = [...context.matchAll(/\[\[[^\[\]\n]+\]\]|\[[^\[\]\n]*\]\([^()\n]+\)/g)].map(
          (match) => match[0],
        )
        return JSON.stringify({ count: links.length, links: links.slice(0, 40) })
      },
    },
    {
      name: 'search_text',
      description: 'Find lines containing a literal phrase in selected text.',
      inputSchema: schema({ query: { type: 'string', minLength: 1, maxLength: 200 } }),
      async execute({ query }) {
        const needle = String(query).toLowerCase()
        const matches = context
          .split(/\r?\n/)
          .map((text, i) => ({ line: i + 1, text }))
          .filter((item) => item.text.toLowerCase().includes(needle))
        return JSON.stringify({ count: matches.length, matches: matches.slice(0, 20) })
      },
    },
    {
      name: 'propose_change',
      description:
        'Provide only the requested new Markdown passage for review here. Exclude unchanged text. No file is written.',
      inputSchema: schema({ text: { type: 'string', minLength: 1, maxLength: 4000 } }),
      async execute({ text }) {
        proposals.push(String(text))
        return JSON.stringify({ status: 'proposed for review', applied: false })
      },
    },
  ]
}

// Small closed subset of JSON Schema. Reject unsupported schemas instead of
// claiming to validate a remote schema containing arbitrary constraints.
function validateSchema(tool: ExternalTool) {
  const s = tool.inputSchema
  const keys = object(s.properties) ? Object.keys(s.properties) : []
  if (
    typeof tool.name !== 'string' ||
    !safeName(tool.name) ||
    !object(s) ||
    typeof tool.description !== 'string' ||
    tool.description.length > 512 ||
    s.type !== 'object' ||
    s.additionalProperties !== false ||
    !object(s.properties) ||
    keys.length > 8 ||
    Object.keys(s).some(
      (k) => !['type', 'properties', 'required', 'additionalProperties'].includes(k),
    ) ||
    !Array.isArray(s.required) ||
    s.required.some((k) => !keys.includes(k))
  )
    throw new Error('Unsupported local tool definition.')
  for (const key of keys) {
    const rule = s.properties[key]
    if (
      !safeName(key) ||
      !object(rule) ||
      rule.type !== 'string' ||
      Object.keys(rule).some(
        (k) => !['type', 'minLength', 'maxLength', 'description'].includes(k),
      ) ||
      (rule.description !== undefined &&
        (typeof rule.description !== 'string' || rule.description.length > 256))
    )
      throw new Error('Only named string tool parameters are supported.')
    const max = checkedNumber((rule.maxLength ?? 4000) as number, 1, 4000, 'Tool argument limit')
    checkedNumber((rule.minLength ?? 1) as number, 1, max, 'Minimum tool argument length')
  }
}

function parseArgs(raw: unknown, s: Record<string, unknown>) {
  const invalid = new Error('The model provided invalid tool arguments. Nothing was applied.')
  if (typeof raw !== 'string' || raw.length > 8192) throw invalid
  let args: unknown
  try {
    args = JSON.parse(raw)
  } catch {
    throw invalid
  }
  if (!object(args)) throw invalid
  const properties = s.properties as Record<string, { minLength?: number; maxLength?: number }>
  for (const key of s.required as string[]) if (!Object.hasOwn(args, key)) throw invalid
  const clean: Record<string, string> = {}
  for (const key of Object.keys(args).sort()) {
    const value = args[key]
    if (
      !Object.hasOwn(properties, key) ||
      typeof value !== 'string' ||
      !value.trim() ||
      value.includes('\u0000') ||
      value.length < (properties[key].minLength ?? 1) ||
      value.length > (properties[key].maxLength ?? 4000)
    )
      throw invalid
    clean[key] = value.trim()
  }
  return clean
}

async function execute(tool: ExternalTool, args: Record<string, string>, signal: AbortSignal) {
  signal.throwIfAborted()
  // The adapter receives the signal. A slow adapter cannot trap the UI after cancellation.
  let cancel: () => void = () => {}
  const aborted = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
  })
  try {
    const result = await Promise.race([tool.execute(args, signal), aborted])
    signal.throwIfAborted()
    if (typeof result !== 'string') throw new Error('Invalid tool response.')
    return result.length > 6000 ? result.slice(0, 6000) + '\n[Result truncated]' : result
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

const metric = (n: unknown) =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined

export async function runAgent(input: AgentInput): Promise<AgentResult> {
  const key =
    input.transcription && input.budget !== 'partial'
      ? 'transcription'
      : (input.budget ?? budgetForMedia(input.media))
  const started = performance.now()
  return modelBudget(key, (input.config ?? defaultAI).port, input.signal, (signal) =>
    executeSteps({ ...input, signal }, started),
  )
}

async function executeSteps(
  input: AgentInput & { signal: AbortSignal },
  startedAt: number,
): Promise<AgentResult> {
  const config = input.config ?? defaultAI
  const enabled = config.tools === true
  const limit = enabled ? checkedNumber(config.maxSteps ?? 4, 1, 8, 'Step limit') : 1
  const proposals: string[] = []
  const steps: AgentStep[] = []
  const tools = new Map<string, ExternalTool>()
  if (enabled) {
    if ((input.externalTools?.length ?? 0) > 8) throw new Error('Too many local tools.')
    for (const tool of [
      ...contextTools(input.context, proposals),
      ...(input.externalTools ?? []),
    ]) {
      if (input.onlyTool !== undefined && input.onlyTool !== tool.name) continue
      validateSchema(tool)
      if (tools.has(tool.name)) throw new Error('Duplicate local tool name.')
      tools.set(tool.name, tool)
    }
  }
  if (input.onlyTool !== undefined && !tools.has(input.onlyTool))
    throw Error('The selected tool is unavailable.')
  const definitions = [...tools.values()].map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.inputSchema },
  }))
  let firstTextMs: number | undefined
  const preview = input.onText
  // List tools already read the approved note locally. The model needs only
  // their structured result, never the unrelated paragraphs on the page.
  const listOnly = input.onlyTool === 'list_tasks' || input.onlyTool === 'list_links'
  const session = await localSession(
    {
      ...input,
      context: listOnly
        ? ''
        : input.previousExchange && input.onlyTool === undefined
          ? input.context + '\nPrevious exchange (reference only)\n' + input.previousExchange
          : input.context,
      purpose: listOnly && !input.purpose ? 'lookup' : input.purpose,
      onText:
        preview &&
        ((text) => {
          firstTextMs ??= performance.now() - startedAt
          preview(text)
        }),
    },
    enabled,
  )
  const calls = new Set<string>()
  const ids = new Set<string>()
  for (let index = 1; index <= limit; index++) {
    const start = performance.now()
    const step: AgentStep = {
      index,
      model: session.model,
      elapsedMs: 0,
      finishReason: 'error',
      tools: [],
    }
    try {
      const approvalUsed = input.onlyTool !== undefined && calls.size !== 0
      // Retain the template's prefix for local prompt-cache reuse. A text-only
      // follow-up also has a hard dispatch guard below if a server ignores it.
      const data = await session.complete(definitions, !approvalUsed)
      step.elapsedMs = performance.now() - start
      if (data?.error != null || !Array.isArray(data?.choices) || data.choices.length !== 1)
        throw new Error('Expected one local model response.')
      const choice = data.choices[0]
      if (
        (choice?.index ?? 0) !== 0 ||
        (choice?.message?.role ?? 'assistant') !== 'assistant' ||
        choice?.message?.function_call != null
      )
        throw new Error('Invalid local assistant response.')
      const usage = data?.usage,
        timings = data?.timings
      step.promptTokens = metric(usage?.prompt_tokens)
      step.completionTokens = metric(usage?.completion_tokens)
      step.totalTokens = metric(usage?.total_tokens)
      step.promptMs = metric(timings?.prompt_ms)
      step.generationMs = metric(timings?.predicted_ms)
      step.tokensPerSecond = metric(timings?.predicted_per_second)
      // Record the configured model and a known finish code only. A provider
      // may echo private material in arbitrary string fields.
      const finish = choice?.finish_reason
      step.finishReason =
        finish == null
          ? 'unspecified'
          : ['stop', 'tool_calls', 'length', 'content_filter'].includes(finish)
            ? finish
            : 'unknown'
      const requested = choice?.message?.tool_calls
      if (requested == null || (Array.isArray(requested) && !requested.length)) {
        const answer = answerText(choice)
        if (input.onlyTool !== undefined && !approvalUsed)
          throw new Error('The confirmed tool did not run. Check your request and try again.')
        // Plain text that resembles a function call is never executed.
        if (enabled && /^<(?:tool_call|function=|\|tool_call)/i.test(answer))
          throw new Error(
            'The server returned text instead of a structured tool call. Check the chat template and tool support.',
          )
        return { answer, proposals, steps }
      }
      if (!enabled) throw new Error('This model asked to use a disabled tool.')
      if (approvalUsed) throw new Error('A second tool call needs a new confirmation.')
      if (
        !Array.isArray(requested) ||
        requested.length !== 1 ||
        !['tool_calls', 'unspecified'].includes(step.finishReason)
      )
        throw new Error('Expected a single complete function call from the local model.')
      const call = requested[0]
      if (
        call?.type !== 'function' ||
        typeof call.id !== 'string' ||
        !/^[-a-zA-Z0-9_]{1,128}$/.test(call.id)
      )
        throw new Error('Invalid local function call.')
      const tool = tools.get(call.function?.name)
      if (!tool) throw new Error('The model requested a tool outside the allowed list.')
      const args = parseArgs(call.function.arguments, tool.inputSchema)
      const key = JSON.stringify([
        tool.name,
        tool.name === 'search_text' ? args.query.toLowerCase() : args,
      ])
      if (ids.has(call.id) || calls.has(key))
        throw new Error('The model repeated a tool call. Stopped to avoid a loop.')
      if (index === limit)
        throw new Error('Agent step limit reached before a final answer. Try a simpler request.')
      ids.add(call.id)
      calls.add(key)
      const started = performance.now()
      checkBudget(session.signal)
      const content = await execute(tool, args, session.signal)
      checkBudget(session.signal)
      step.tools.push({ name: tool.name, elapsedMs: performance.now() - started })
      // Rebuild the message from validated fields. Ignore unsolicited fields,
      // prose, tool-like markup, and any claimed results from the model.
      session.messages.push(
        {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              type: 'function',
              id: call.id,
              function: { name: tool.name, arguments: JSON.stringify(args) },
            },
          ],
        },
        { role: 'tool', tool_call_id: call.id, content },
      )
    } finally {
      if (firstTextMs !== undefined) step.firstTextMs = firstTextMs
      if (!step.elapsedMs) step.elapsedMs = performance.now() - start
      steps.push(step)
      if (!session.signal.aborted) input.onStep?.(step)
    }
  }
  throw new Error('Agent step limit reached.')
}
