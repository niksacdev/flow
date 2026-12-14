import { isCommitment, prose } from './context'
import { studyCards } from './studyCards'
import { isTool, toolIds as all, workspaceRegistry, type Tool } from './workspaceRegistry'
import type { WritingKind } from './writingContext'

export { toolNames, type Tool } from './workspaceRegistry'
export type Layout = { show: Tool[]; hide: Tool[] }
export const emptyLayout: Layout = { show: [], hide: [] }

// Validate at both boundaries. Neither a model response nor a saved preference
// can introduce controls, invoke actions or provide UI text.
function tools(value: unknown): Tool[] {
  if (!Array.isArray(value)) return []
  const ids = value.slice(0, all.length).filter(isTool)
  return [...new Set(ids)]
}

function clean(layout: Layout): Layout {
  const show = tools(layout?.show)
  return { show, hide: tools(layout?.hide).filter((id) => !show.includes(id)) }
}

// Check a bounded excerpt of the current page. Graph matching happens separately.
function cues(text: string) {
  const sample = text.slice(0, 6000)
  if (/^\uFEFF?---[ \t]*(?:\r?\n|$)/.test(sample) && !/\n(?:---|\.\.\.)[ \t]*\r?$/m.test(sample))
    return { outline: false, tasks: false }
  const lines = prose(sample)
  return {
    outline: lines.some((line) => /^ {0,3}#{1,6}\s+\S/.test(line)),
    tasks: lines.some(
      (line) =>
        /^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+\S/.test(line) ||
        isCommitment(line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').trim()),
    ),
  }
}

export function compose(
  text: string,
  kind: WritingKind,
  related: boolean,
  model: Tool[] | undefined,
  layout: Layout,
): Tool[] {
  const { show, hide } = clean(layout)
  if (show.length + hide.length === all.length || (kind === 'journal' && !model?.length))
    return show
  const available: Record<Tool, boolean> = {
    ...cues(text),
    connections: related,
    tags: true,
    format: true,
    review: studyCards(text).length > 0,
  }
  const suggested = tools(model).filter((id) => available[id] && !hide.includes(id))
  const result = new Set(show)
  for (const id of suggested) result.add(id)
  if (kind !== 'journal') {
    if (!suggested.length) {
      for (const id of all)
        if (workspaceRegistry[id].fallback === 'context' && available[id] && !hide.includes(id))
          result.add(id)
    }
    for (const id of all)
      if (workspaceRegistry[id].fallback === 'default' && available[id] && !hide.includes(id))
        result.add(id)
  }
  return [...result]
}

type Action =
  { op: 'show' | 'hide'; tools: Tool[] } | { op: 'focus' | 'reset' | 'remember' | 'forget' }

// Only for a completed command. Match the whole utterance and reject a list
// if any member is ambiguous, unknown or starts a different instruction.
export function layoutCommand(text: string): Action | undefined {
  if (text.length > 256 || /[\x00-\x1f\x7f\u2028\u2029]/.test(text)) return
  const key = text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/, '')
    .trim()
    .replace(/^(?:hey[ ,]+)?(?:flow|day ?leaf)[ ,:]+/, '')
    .replace(/^(?:(?:can|could|would) you )?(?:please,? )?/, '')
    .replace(/,? please$/, '')
  if (
    /^(?:just (?:my|the) (?:words|text)|words only|focus|(?:enter )?focus mode|hide all tools)$/.test(
      key,
    )
  )
    return { op: 'focus' }
  if (
    /^(?:(?:reset|restore) (?:(?:this|my|the) )?layout|(?:use )?(?:the )?(?:default|automatic) layout)$/.test(
      key,
    )
  )
    return { op: 'reset' }
  if (/^(?:remember|save) (?:this|my|the) layout$/.test(key)) return { op: 'remember' }
  if (/^forget (?:(?:this|my|the) )?(?:saved )?layout$/.test(key)) return { op: 'forget' }
  const direct = all.filter((id) => {
    const entry = workspaceRegistry[id]
    return 'command' in entry && entry.command.test(key)
  })
  if (direct.length) return direct.length === 1 ? { op: 'show', tools: direct } : undefined
  const command =
    /^(show(?: me)?|open|display|bring up|turn on|hide|close|dismiss|turn off|put away) (.+)$/.exec(
      key,
    )
  if (!command) return
  const op = /^(?:hide|close|dismiss|turn off|put away)$/.test(command[1]) ? 'hide' : 'show'
  const requested = new Set<Tool>()
  for (const part of command[2].split(/, *(?:and )?| (?:and|plus|&) /)) {
    const name = part.trim().replace(/^(?:my|the) /, '')
    const ids = all.filter((id) => workspaceRegistry[id].aliases.test(name))
    if (ids.length !== 1) return
    requested.add(ids[0])
  }
  return { op, tools: [...requested] }
}

// Layout changes are session-only. The caller handles explicit remember/forget.
export function adjustLayout(layout: Layout, action: Action): Layout {
  if (action.op === 'reset') return { show: [], hide: [] }
  if (action.op === 'focus') return { show: [], hide: [...all] }
  const next = clean(layout)
  if ('tools' in action) {
    const requested = tools(action.tools)
    const other = action.op === 'show' ? 'hide' : 'show'
    next[other] = next[other].filter((id) => !requested.includes(id))
    next[action.op] = [...new Set([...next[action.op], ...requested])]
  }
  return next
}

function keyFor(kind: WritingKind) {
  if (kind === 'note' || kind === 'journal' || kind === 'blog')
    return 'dayleaf-writing-layout-v1-' + kind
}

export function loadLayout(kind: WritingKind): Layout {
  try {
    const key = keyFor(kind)
    const raw = key && localStorage.getItem(key)
    if (raw && raw.length <= 512) return clean(JSON.parse(raw))
  } catch {
    // The default layout is usable with device storage disabled.
  }
  return { show: [], hide: [] }
}

export function storeLayout(kind: WritingKind, layout?: Layout): boolean {
  const key = keyFor(kind)
  if (!key) return false
  try {
    if (layout === undefined) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(clean(layout)))
    return true
  } catch {
    return false
  }
}
