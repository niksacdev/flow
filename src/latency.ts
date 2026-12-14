// Milliseconds of model work per user action, including discovery, media
// preparation and every tool round. An instant result never waits for this clock.
export const budgets = Object.freeze({
  discovery: 2500,
  composition: 2200,
  intent: 1800,
  command: 3000,
  charm: 2400,
  summary: 3500,
  tasks: 3200,
  tags: 2750,
  reply: 18000,
  draft: 45000,
  partial: 4500,
  transcription: 30000,
  text: 30000,
  vision: 40000,
  audio: 60000,
  video: 90000,
})
export type BudgetKey = keyof typeof budgets

export const budgetLabels: Record<BudgetKey, string> = {
  discovery: 'Model check',
  composition: 'Writing tools',
  intent: 'Writing view',
  command: 'Command suggestion',
  charm: 'Charm suggestion',
  summary: 'Quick summary',
  tasks: 'Action items',
  tags: 'Tag suggestions',
  reply: 'Voice reply',
  draft: 'Writing a draft',
  partial: 'Live dictation',
  transcription: 'Transcription',
  text: 'Text assistant',
  vision: 'Image analysis',
  audio: 'Audio analysis',
  video: 'Video analysis',
}
export function budgetForMedia(file?: Pick<File, 'type'>): BudgetKey {
  if (file?.type.startsWith('image/')) return 'vision'
  if (file?.type.startsWith('audio/')) return 'audio'
  if (file?.type.startsWith('video/')) return 'video'
  return 'text'
}

export class BudgetExceeded extends Error {
  readonly budget: BudgetKey
  constructor(key: BudgetKey) {
    super(
      budgetLabels[key] +
        ' reached the ' +
        budgets[key] / 1000 +
        ' s limit. Try a shorter request or a faster local model.',
    )
    this.name = 'BudgetExceeded'
    this.budget = key
  }
}

// Timers can run late in a busy or suspended tab. Check the monotonic
// deadline again before dispatching a tool, sending data or accepting output.
const checks = new WeakMap<AbortSignal, () => void>()
export function checkBudget(signal: AbortSignal) {
  checks.get(signal)?.()
  signal.throwIfAborted()
}

export async function withinBudget<T>(
  key: BudgetKey,
  parent: AbortSignal | undefined,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  parent?.throwIfAborted()
  const end = performance.now() + budgets[key]
  const controller = new AbortController()
  const signal = controller.signal
  const expire = () => controller.abort(new BudgetExceeded(key))
  const stop = () => controller.abort(parent?.reason)
  const timeout = setTimeout(expire, budgets[key])
  const check = () => {
    if (performance.now() >= end) expire()
  }
  checks.set(signal, check)
  parent?.addEventListener('abort', stop, { once: true })
  // A codec, plug-in or test transport may ignore AbortSignal. Release the UI
  // at the deadline anyway, and reject any late continuation at the next gate.
  let rejectAbort!: () => void
  const cancelled = new Promise<never>((_, reject) => {
    rejectAbort = () => reject(signal.reason)
    signal.addEventListener('abort', rejectAbort, { once: true })
  })
  try {
    const result = await Promise.race([cancelled, run(signal)])
    checkBudget(signal)
    return result
  } catch (error) {
    checkBudget(signal)
    throw error
  } finally {
    clearTimeout(timeout)
    checks.delete(signal)
    parent?.removeEventListener('abort', stop)
    signal.removeEventListener('abort', rejectAbort)
  }
}

// The bundled server has one inference slot. A background refinement must
// never queue ahead of a requested answer or a new voice transcription.
const refining = new Map<number, AbortController>()
const foreground = new Map<number, number>()

// Watch only while optional inference is running. A pair of visibly slow
// frames is enough to yield the device, regardless of what caused the stall.
export const slowFrameMs = 100
function protectInput(attempt: AbortController) {
  if (typeof document === 'undefined' || typeof requestAnimationFrame !== 'function')
    return () => {}
  let last: number | undefined
  let slow = false
  let frame = 0
  const stop = () => attempt.abort()
  const sample = (now: number) => {
    const delayed = last !== undefined && now - last >= slowFrameMs
    if (delayed && slow) return stop()
    slow = delayed
    last = now
    frame = requestAnimationFrame(sample)
  }
  if (document.hidden) stop()
  else {
    frame = requestAnimationFrame(sample)
    document.addEventListener('visibilitychange', stop, { once: true })
  }
  return () => {
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange', stop)
  }
}

export async function modelBudget<T>(
  key: BudgetKey,
  port: number,
  parent: AbortSignal | undefined,
  run: (signal: AbortSignal) => Promise<T>,
) {
  parent?.throwIfAborted()
  const optional =
    key === 'summary' ||
    key === 'tasks' ||
    key === 'tags' ||
    key === 'partial' ||
    key === 'intent' ||
    key === 'composition'
  if (optional && foreground.has(port)) throw new DOMException('Local model busy', 'AbortError')
  refining.get(port)?.abort()
  if (optional) {
    const attempt = new AbortController()
    const release = protectInput(attempt)
    refining.set(port, attempt)
    try {
      return await withinBudget(
        key,
        parent ? AbortSignal.any([parent, attempt.signal]) : attempt.signal,
        run,
      )
    } finally {
      release()
      if (refining.get(port) === attempt) refining.delete(port)
    }
  }
  foreground.set(port, (foreground.get(port) || 0) + 1)
  try {
    return await withinBudget(key, parent, run)
  } finally {
    const remaining = foreground.get(port)! - 1
    if (remaining) foreground.set(port, remaining)
    else foreground.delete(port)
  }
}
