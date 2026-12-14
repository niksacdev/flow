import type { DesktopState } from './desktop.ts'

// Keep the live install state out of saved preferences and the browser build's
// local server defaults. A byte update only needs to repaint the progress UI.
let current: DesktopState | undefined
const observers = new Set<() => void>()
export const desktopSnapshot = () => current
export function observeDesktop(listener: () => void) {
  observers.add(listener)
  return () => {
    observers.delete(listener)
  }
}
export function readyMode() {
  if (!current) return undefined
  return current.stage === 'ready' ? current.mode : 'off'
}
function publish(next: DesktopState) {
  current = next
  for (const notify of observers) notify()
}
function unavailable(): DesktopState {
  return {
    stage: 'error',
    mode: current?.mode ?? 'ensemble',
    error:
      'Flow couldn’t reach model setup. Reopen the app to try again. You can still write offline.',
  }
}

export function connectDesktop(first: (state: DesktopState) => void) {
  const bridge = window.flowDesktop!
  let live = true
  let waiting = true
  const timer = setTimeout(failed, 3000)
  function update(state: DesktopState) {
    if (!live) return
    publish(state)
    if (!waiting) return
    waiting = false
    clearTimeout(timer)
    first(state)
  }
  function failed() {
    if (!live || !waiting) return
    update(unavailable())
  }
  // Subscribe first so a slow initial read can't overwrite fresher progress.
  const stop = bridge.subscribe(update)
  bridge.status().then((state) => {
    if (waiting) update(state)
  }, failed)
  return () => {
    live = false
    clearTimeout(timer)
    stop()
  }
}

export async function changeModels(mode: DesktopState['mode'] | 'cancel') {
  const bridge = window.flowDesktop!
  const before = current
  try {
    if (mode === 'cancel') await bridge.cancel()
    else await bridge.choose(mode)
  } catch {
    if (current === before) publish(unavailable())
  }
}

// The host also enforces these boundaries. Give a useful next step before
// opening a microphone or preparing a request for an unavailable local model.
export function modelHint(port: number) {
  if (!current || (port !== 8080 && port !== 8087)) return
  const mode = readyMode()
  if (mode === 'ensemble' || (mode === 'omni' && port === 8080)) return
  if (['downloading', 'checking', 'verifying', 'starting'].includes(current.stage))
    return 'Your models are getting ready. Keep typing or check progress in Settings → Models.'
  return 'Set up ' + (port === 8080 ? 'LFM3 Omni' : 'd1') + ' in Settings → Models.'
}
