import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Bell,
  BellRing,
  Check,
  Clock,
  Plus,
  Search,
  X,
  FolderOpen,
  ShieldCheck,
  ArrowUpRight,
} from 'lucide-react'
import type { Note } from './types'
import {
  acceptTask,
  setTaskReminder,
  search,
  suggestions,
  tasks,
  toggleTask,
  type Task,
} from './context'
import { Glyph } from './demo'
import { Models, Diagnostics, type Panel, type Controls } from './LocalSettings'
import type { Run } from './local'
import ObsidianSettings from './ObsidianSettings'
import type { ObsidianConfig } from './obsidian'
export function Modal({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    ;(el.querySelector('[data-focus]') as HTMLElement)?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="modal"
      ref={ref}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="inside">
        <div className="line modalhead">
          <h2>{title}</h2>
          <div className="flex" />
          <button title="Close" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
type ToolProps = { notes: Note[]; go: (n: Note) => void }
export function SearchBox({ notes, go, initial }: { initial: string } & ToolProps) {
  const [query, set] = useState(initial)
  const results = search(notes, query, 60)
  return (
    <>
      <div className="field line">
        <Search size={17} />
        <input
          aria-label="Search"
          data-focus
          placeholder="Titles, text or #tags"
          value={query}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results[0]) go(results[0])
          }}
        />
      </div>
      {results.map((n) => (
        <button key={n.id} className="result" onClick={() => go(n)}>
          <Glyph note={n} />
          <span>{n.title || 'Untitled'}</span>
          <div className="flex" />
          <small>{n.folder}</small>
        </button>
      ))}
      {!results.length && <p>No matching notes.</p>}
    </>
  )
}
export function taskKey(task: Task) {
  return task.noteId + '/' + task.line
}
export function TaskList({
  notes,
  go,
  change,
  current,
  notifications,
  toggle,
}: {
  change: (n: Note, body: string) => void
  current: Note
  notifications: boolean
  toggle: () => void
} & ToolProps) {
  const [text, setText] = useState('')
  const [date, setDate] = useState('')
  const [open, setOpen] = useState('')
  const [done, setDone] = useState(false)
  const all = notes.flatMap(tasks)
  const proposed = notes.flatMap((n) => suggestions(n))
  function render(t: Task, suggested = false) {
    const n = notes.find((n) => n.id === t.noteId)!
    const key = taskKey(t)
    function setReminder(value: string) {
      change(n, setTaskReminder(n.body, t.line, value))
      setOpen('')
    }
    return (
      <div className="task" key={key}>
        <div className="line">
          {suggested ? (
            <button
              className="link"
              title="Make task"
              onClick={() => change(n, acceptTask(n.body, t.line))}
            >
              <Plus size={16} />
              Add
            </button>
          ) : (
            <input
              aria-label={t.text}
              type="checkbox"
              checked={t.done}
              onChange={() => change(n, toggleTask(n.body, t.line))}
            />
          )}
          <div className="flex">
            <div className={t.done ? 'done' : ''}>{t.text}</div>
            <button className="source" onClick={() => go(n)}>
              {n.title || 'Untitled'}
              <ArrowUpRight size={12} />
            </button>
          </div>
          {!suggested && (
            <button
              title="Set reminder"
              className="bell"
              onClick={() => setOpen(open === key ? '' : key)}
            >
              {t.remindAt && (
                <small>
                  {new Date(t.remindAt).toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </small>
              )}
              <Bell size={16} />
            </button>
          )}
        </div>
        {open === key && (
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault()
              setReminder(String(new FormData(e.currentTarget).get('at')))
            }}
          >
            <Clock size={15} />
            <input
              required
              type="datetime-local"
              name="at"
              aria-label="Remind at"
              defaultValue={t.remindAt}
            />
            <button className="primary">Set</button>
            {t.remindAt && (
              <button type="button" onClick={() => setReminder('')}>
                Clear time
              </button>
            )}
          </form>
        )}
      </div>
    )
  }
  return (
    <>
      <form
        className="taskform"
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) {
            change(
              current,
              current.body +
                '\n\n- [ ] ' +
                text.trim() +
                (date ? ' ⏰ ' + date.replace('T', ' ') : ''),
            )
            setText('')
            setDate('')
          }
        }}
      >
        <input
          className="field"
          data-focus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'Add a task to ' + (current.title || 'Untitled')}
          aria-label="New task"
        />
        <div className="line">
          <input
            type="datetime-local"
            title="Optional reminder"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <div className="flex" />
          <button className="primary" disabled={!text.trim()}>
            <Plus size={15} />
            Add task
          </button>
        </div>
      </form>
      <div className="sectionhead">Open · {all.filter((t) => !t.done).length}</div>
      {all.filter((t) => !t.done).map((t) => render(t))}
      {proposed.length > 0 && (
        <>
          <div className="sectionhead">Suggested from your notes</div>
          {proposed.map((t) => render(t, true))}
        </>
      )}
      <button className="link" onClick={() => setDone(!done)}>
        <Check size={16} />
        {done ? 'Hide' : 'Show'} completed ({all.filter((t) => t.done).length})
      </button>
      {done && all.filter((t) => t.done).map((t) => render(t))}
      <hr />
      <button className="link" onClick={toggle}>
        <BellRing size={16} />
        {notifications ? 'Disable' : 'Enable'} desktop notifications
      </button>
      <small>
        Reminders run while the workspace is open. Dated tasks default to 9 am. Notifications hide
        task text.
      </small>
    </>
  )
}
import type { Vocabulary } from './vocabulary'
import CommandMemory from './CommandMemory'
export function Settings(
  p: Controls & {
    openVault: () => void
    local: () => void
    connect: boolean
    initial: Panel
    profile: () => void
    vocab: Vocabulary
    updateVocab: (v: Vocabulary) => void
    runs: Run[]
    clear: () => void
    obsidian: ObsidianConfig
    setObsidian: (c: ObsidianConfig) => void
  },
) {
  const [panel, setPanel] = useState<Panel>(p.initial)
  const { connect, openVault, local } = p
  return (
    <>
      <nav className="settingnav" aria-label="Settings sections">
        {(['Workspace', 'Models', 'Geek mode', 'Obsidian', 'Commands'] as const).map((name) => (
          <button key={name} aria-pressed={panel === name} onClick={() => setPanel(name)}>
            {name}
          </button>
        ))}
      </nav>
      {panel === 'Commands' && <CommandMemory vocab={p.vocab} update={p.updateVocab} />}
      {panel === 'Models' && <Models {...p} />}
      {panel === 'Geek mode' && <Diagnostics {...p} />}
      {panel === 'Obsidian' && <ObsidianSettings config={p.obsidian} setConfig={p.setObsidian} />}
      {panel === 'Workspace' && (
        <div className="settings">
          <div className="sectionhead">Workspace</div>
          <p>
            Choose a folder of Markdown notes. The app reads it on this device. Changes stay in
            memory until you save.
          </p>
          <div className="line">
            <button className="primary" onClick={openVault}>
              <FolderOpen size={16} />
              Open Obsidian vault
            </button>
            {connect && (
              <button className="link" onClick={local}>
                Leave vault
              </button>
            )}
          </div>
          <hr />
          <div className="sectionhead">Voice and typing</div>
          <p>
            Change your preferred input, spoken replies and follow-up listening. Teach Flow your own
            shortcuts.
          </p>
          <button className="link" onClick={p.profile}>
            Voice profile <ArrowUpRight size={14} />
          </button>
          <button className="link" onClick={() => setPanel('Commands')}>
            Command memory <ArrowUpRight size={14} />
          </button>
          <hr />
          <div className="sectionhead">Local AI and tools</div>
          <p>
            Start with LFM3 Omni, or choose a local model for each kind of input. Review every
            proposed edit before it reaches a note.
          </p>
          <div className="line">
            <button className="link" onClick={() => setPanel('Models')}>
              Choose models <ArrowUpRight size={14} />
            </button>
            <button className="link" onClick={() => setPanel('Geek mode')}>
              Performance and tools <ArrowUpRight size={14} />
            </button>
          </div>
          <hr />
          <div className="line">
            <ShieldCheck size={16} />
            Storage and privacy
          </div>
          <p>
            Personal notes are stored in{' '}
            {window.flowDesktop ? 'Flow on this Mac' : 'this browser profile'}. Vault content stays
            in your own folder. Neither is encrypted by the editor. Keep backups and enable
            FileVault on your Mac.
          </p>
        </div>
      )}
    </>
  )
}
