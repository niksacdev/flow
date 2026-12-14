import { useEffect, useMemo, useRef, useState } from 'react'
import {
  adjustLayout,
  compose,
  layoutCommand,
  loadLayout,
  storeLayout,
  toolNames,
  type Layout,
  type Tool,
} from './workspace'
import { suggestTools } from './workspaceModel'
import { type Preferences, quickAIEnabled, type Run } from './local'
import type { WritingKind } from './writingContext'

export const tools = Object.keys(toolNames) as Tool[]
type Options = {
  text: string
  kind: WritingKind
  config: Preferences
  related: boolean
  idle: boolean
  report: (r: Run) => void
  message: (s: string) => void
  firstPass: boolean
}

export function useWorkspace({
  text,
  kind,
  config,
  related,
  idle,
  report,
  message,
  firstPass,
}: Options) {
  const [custom, setCustom] = useState<Partial<Record<WritingKind, Layout>>>({})
  const layout = useMemo(() => custom[kind] ?? loadLayout(kind), [custom, kind])
  const [model, setModel] = useState<{ scope: symbol; tools: Tool[] }>()
  const scope = useMemo(() => Symbol(), [text, kind, config, layout])
  const emit = useRef(report)
  emit.current = report
  const lastRun = useRef(-Infinity)
  const fixed = layout.show.length + layout.hide.length === tools.length

  // Follow a settled change, never an audio fragment or a keypress. Leave room
  // for the initial view and voice tags first. Never retry a stale sample.
  const completed = useRef<symbol | null>(null)
  useEffect(() => {
    if (
      !idle ||
      fixed ||
      !quickAIEnabled(config) ||
      text.length < 24 ||
      text.length > 32000 ||
      completed.current === scope
    )
      return
    const controller = new AbortController()
    const delay = Math.max(firstPass ? 3350 : 1250, 6000 - (performance.now() - lastRun.current))
    const timer = setTimeout(async () => {
      lastRun.current = performance.now()
      completed.current = scope
      const result = await suggestTools(text, kind, config, controller.signal, (r) =>
        emit.current(r),
      )
      if (result && !controller.signal.aborted) setModel({ scope, tools: result })
    }, delay)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [scope, idle, fixed, config, kind, text, firstPass])

  const recommended = model?.scope === scope ? model.tools : undefined
  const visible = useMemo(
    () => compose(text.slice(0, 6000), kind, related, recommended, layout),
    [text, kind, related, recommended, layout],
  )
  const has = (tool: Tool) => visible.includes(tool)
  function adjust(action: NonNullable<ReturnType<typeof layoutCommand>>) {
    let next = adjustLayout(layout, action)
    if (action.op === 'remember') {
      // Persist only panel names, including the explicit absence of tools.
      next = { show: visible, hide: tools.filter((t) => !has(t)) }
      if (!storeLayout(kind, next)) {
        message('Couldn’t remember the layout on this device.')
        return
      }
      message('Layout remembered for this writing view.')
    } else if (action.op === 'forget') {
      if (!storeLayout(kind, undefined)) {
        message('Couldn’t clear the saved layout.')
        return
      }
      next = loadLayout(kind)
      message('Back to automatic on this device.')
    } else message('')
    setCustom((old) => ({ ...old, [kind]: next }))
  }
  return {
    visible,
    has,
    layout,
    recommended,
    adjust,
    focus: tools.every((t) => layout.hide.includes(t)),
    toggle: (t: Tool) => adjust({ op: has(t) ? 'hide' : 'show', tools: [t] }),
  }
}
