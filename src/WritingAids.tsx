import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronRight,
  Hash,
  Layers,
  ListChecks,
  ListTree,
  Network,
  Plus,
  Sparkles,
  Square,
  SquareCheck,
  Type,
  X,
} from 'lucide-react'
import type { Editor } from '@tiptap/react'
import { actions } from './Editor'
import { acceptTask, suggestions, tasks, toggleTask } from './context'
import { studyCards, type StudyCard } from './studyCards'
import type { useWorkspace } from './useWorkspace'
import { isInlineTool, type InlineTool, type Tool, toolIds, toolNames } from './workspaceRegistry'

type Workspace = ReturnType<typeof useWorkspace>
const icons = {
  outline: ListTree,
  tasks: ListChecks,
  connections: Network,
  tags: Hash,
  format: Type,
  review: Layers,
} satisfies Record<Tool, typeof Type>

export function LayoutMenu({ view, close }: { view: Workspace; close: () => void }) {
  return (
    <div className="nb-popover nb-layout">
      <strong>On this page</strong>
      <small>Mix the tools you want. Save a layout to use it again.</small>
      {toolIds.map((id) => {
        const Icon = icons[id]
        return (
          <button key={id} aria-pressed={view.has(id)} onClick={() => view.toggle(id)}>
            <Icon size={15} />
            {toolNames[id]}
            {view.recommended?.includes(id) && <Sparkles size={13} />}
            <span className="flex" />
            {view.has(id) && <Check size={15} />}
          </button>
        )
      })}
      <hr />
      {(
        [
          ['focus', 'Just my words'],
          ['reset', 'Automatic layout'],
          ['remember', 'Remember this layout'],
          ['forget', 'Forget saved layout'],
        ] as const
      ).map(([op, name]) => (
        <button
          key={op}
          onClick={() => {
            view.adjust({ op })
            close()
          }}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

export function Formatting({ editor }: { editor: Editor | null }) {
  return (
    <div className="nb-tools">
      {actions.slice(0, 6).map(({ name, icon: Icon, run }) => (
        <button
          key={name}
          disabled={!editor}
          title={name}
          aria-label={name}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor && run(editor)}
        >
          <Icon size={17} />
        </button>
      ))}
    </div>
  )
}

type Props = {
  view: Workspace
  editor: Editor | null
  text: string
  edit: (text: string) => void
  related: { id: string; title: string; reason: string }[]
  opened?: Tool
  open: (tool?: Tool) => void
}
function Outline({ editor, text }: Props) {
  const headings = useMemo(() => {
    const headings: { pos: number; title: string }[] = []
    editor?.state.doc.descendants((node, pos) => {
      if (headings.length >= 32) return false
      if (node.type.name === 'heading')
        headings.push({ pos: pos + 1, title: node.textContent || 'Untitled heading' })
    })
    return headings
  }, [text, editor])
  return headings.length ? (
    headings.map(({ pos, title }) => (
      <button
        key={pos}
        onClick={() => {
          editor?.chain().focus().setTextSelection(pos).scrollIntoView().run()
        }}
      >
        <ChevronRight size={15} />
        {title}
      </button>
    ))
  ) : (
    <button onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>
      <Plus size={15} />
      Turn this paragraph into a heading
    </button>
  )
}
function Tasks({ text, edit, editor }: Props) {
  const items = useMemo(() => {
    const body = text.length > 6000 ? text.slice(0, 6000).split('\n').slice(0, -1).join('\n') : text
    const note = { title: '', id: 'draft', body, icon: '', folder: '' }
    return [
      ...tasks(note).map((item) => ({ ...item, existing: true })),
      ...suggestions(note).map((item) => ({ ...item, existing: false })),
    ]
      .sort((a, b) => a.line - b.line)
      .slice(0, 24)
  }, [text])
  return items.length ? (
    items.map((item) => (
      <button
        key={item.line}
        title={item.existing ? 'Toggle task' : 'Make this a task'}
        onClick={() =>
          edit(item.existing ? toggleTask(text, item.line) : acceptTask(text, item.line))
        }
      >
        {!item.existing ? (
          <Plus size={15} />
        ) : item.done ? (
          <SquareCheck size={15} />
        ) : (
          <Square size={15} />
        )}
        {item.text}
      </button>
    ))
  ) : (
    <button onClick={() => editor?.chain().focus().toggleTaskList().run()}>
      <Plus size={15} />
      Start a checklist here
    </button>
  )
}
function Connections({ related }: Props) {
  return (
    <div className="nb-styles">
      {related.length ? (
        related.map((n) => (
          <div className="nb-link" key={n.id}>
            <Network size={14} />
            <div>
              {n.title}
              <small>{n.reason}</small>
            </div>
          </div>
        ))
      ) : (
        <small>Mention a topic or link a note to see connections.</small>
      )}
    </div>
  )
}
function CardSession({ cards }: { cards: StudyCard[] }) {
  const [index, setIndex] = useState(0)
  const [answer, reveal] = useState<StudyCard>()
  const prompt = useRef<HTMLHeadingElement>(null)
  const current = index % cards.length
  const card = cards[current]
  useLayoutEffect(() => {
    if (answer !== card) prompt.current?.focus({ preventScroll: true })
  }, [card, answer])
  // The reveal belongs to this exact card. Never carry it to an edited definition.
  return (
    <div className="nb-cards" data-active="true">
      <small>
        {current + 1} of {cards.length} · From this page
      </small>
      <h2 ref={prompt} tabIndex={-1}>
        {card.front}
      </h2>
      {answer === card ? (
        <>
          <p role="status">{card.back}</p>
          <button
            onClick={() => {
              reveal(undefined)
              setIndex((current + 1) % cards.length)
            }}
          >
            {current + 1 === cards.length ? 'Start again' : 'Next card'}
            <ChevronRight size={15} />
          </button>
        </>
      ) : (
        <button onClick={() => reveal(card)}>Reveal answer</button>
      )}
    </div>
  )
}

function Review({ text, opened, open }: Props) {
  const cards = useMemo(() => studyCards(text), [text])
  // Remembering the panel never starts a quiz. An empty request must not
  // interrupt typing as soon as the first valid definition appears.
  useLayoutEffect(() => {
    if (opened === 'review' && !cards.length) open(undefined)
  }, [cards.length, opened, open])
  if (!cards.length)
    return <small>Write a term and its definition on a line, separated by a colon.</small>
  if (opened !== 'review')
    return (
      <button onClick={() => open('review')}>
        Start review
        <ChevronRight size={15} />
      </button>
    )
  return <CardSession cards={cards} />
}

const renderers = {
  outline: Outline,
  tasks: Tasks,
  connections: Connections,
  format: Formatting,
  review: Review,
} satisfies Record<InlineTool, React.ComponentType<Props>>

// Contextual controls live alongside one stable editor. Selecting a new aid
// never recreates its document, selection, composition or undo history.
export default function WritingAids(props: Props) {
  const { view, opened, open } = props
  const available = view.visible.filter(isInlineTool)
  if (!available.length) return null
  // Other panels can repeat a definition in a heading, task or linked title.
  // Restore the writer's full arrangement as soon as they leave the quiz.
  const reviewing = opened === 'review' && available.includes('review')
  const details = available.filter((id) =>
    reviewing ? id === 'review' : id === opened || view.layout.show.includes(id) || id === 'format',
  )
  function hide(id: InlineTool) {
    open(undefined)
    view.toggle(id)
    if (reviewing) props.editor?.commands.focus(undefined, { scrollIntoView: false })
  }
  return (
    <div className="nb-inline">
      <div className="nb-shortcuts">
        {available.map((id) => {
          const Icon = icons[id]
          const expanded = details.includes(id)
          return (
            <button
              className={id === 'connections' ? 'nb-related' : ''}
              aria-label={toolNames[id] + ' on page'}
              key={id}
              aria-expanded={expanded}
              onClick={() => {
                if (reviewing && id !== 'review') open(id)
                else if (view.layout.show.includes(id) || id === 'format' || reviewing) hide(id)
                else open(expanded ? undefined : id)
              }}
            >
              <Icon size={15} />
              {toolNames[id]}
              {view.recommended?.includes(id) && <Sparkles size={13} />}
            </button>
          )
        })}
      </div>
      {details.length > 0 && (
        <div className="nb-aids">
          {details.map((id) => {
            const Body = renderers[id]
            return (
              <section key={id} aria-label={toolNames[id]} className="nb-aid">
                <div className="nb-aid-head">
                  <strong>{toolNames[id]}</strong>
                  <button aria-label={'Hide ' + toolNames[id]} onClick={() => hide(id)}>
                    <X size={15} />
                  </button>
                </div>
                <Body {...props} />
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
