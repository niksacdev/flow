// Only application code defines writing tools. The keys are stable model IDs
// and saved preferences. Labels and spoken aliases can change independently.
type Entry = {
  label: string
  modelHint: string
  aliases: RegExp
  command?: RegExp
  placement: 'metadata' | 'inline'
  fallback: 'context' | 'default' | 'off'
}

const entries = {
  outline: {
    label: 'Outline',
    modelHint: 'Navigate sections of a longer piece.',
    aliases: /^(?:(?:page |document )?outline|headings|sections|table of contents)$/,
    placement: 'inline',
    fallback: 'context',
  },
  tasks: {
    label: 'Tasks',
    modelHint: 'Follow up on commitments or action items.',
    aliases: /^(?:tasks|task list|checklist|action items|to[- ]?do(?:s| list))$/,
    placement: 'inline',
    fallback: 'context',
  },
  connections: {
    label: 'Connections',
    modelHint: 'Find related notes and references.',
    aliases:
      /^(?:connections|related notes|linked notes|backlinks|links|(?:context |knowledge )?graph)$/,
    placement: 'inline',
    fallback: 'context',
  },
  tags: {
    label: 'Tags',
    modelHint: 'Organize topics with labels.',
    aliases: /^(?:tags|hashtags|labels|tag suggestions)$/,
    placement: 'metadata',
    fallback: 'default',
  },
  format: {
    label: 'Formatting',
    modelHint: 'Style a heading, list or quotation.',
    aliases: /^(?:format|(?:text )?formatting(?: tools| bar| toolbar)?|toolbar)$/,
    placement: 'inline',
    fallback: 'off',
  },
  review: {
    label: 'Study cards',
    modelHint: 'Practice recall of term definitions or explicit question and answer pairs.',
    aliases: /^(?:study cards|flash ?cards|review cards)$/,
    command: /^quiz me$/,
    placement: 'inline',
    fallback: 'context',
  },
} as const satisfies Record<string, Entry>

export type Tool = keyof typeof entries
export const toolIds = Object.freeze(Object.keys(entries) as Tool[])
export const workspaceRegistry = Object.freeze(
  Object.fromEntries(toolIds.map((id) => [id, Object.freeze({ id, ...entries[id] })])),
) as { readonly [K in Tool]: { readonly id: K } & (typeof entries)[K] }

export type InlineTool = Extract<(typeof workspaceRegistry)[Tool], { placement: 'inline' }>['id']
export const isTool = (id: unknown): id is Tool =>
  typeof id === 'string' && Object.hasOwn(workspaceRegistry, id)
export const isInlineTool = (id: unknown): id is InlineTool =>
  isTool(id) && workspaceRegistry[id].placement === 'inline'

function field(name: 'label' | 'modelHint'): Record<Tool, string> {
  return Object.freeze(
    Object.fromEntries(toolIds.map((id) => [id, workspaceRegistry[id][name]])),
  ) as Record<Tool, string>
}

export const toolNames = field('label')
export const modelHints = field('modelHint')
