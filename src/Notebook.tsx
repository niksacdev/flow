import {
  memo,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Type,
  Ellipsis,
  AudioLines,
  BookOpen,
  Check,
  ChevronDown,
  FileText,
  Hash,
  LockKeyhole,
  MapPin,
  Mic,
  Network,
  PenLine,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  WandSparkles,
  X,
} from 'lucide-react'
import { styles, type Profile, type Style, Sky, Wordmark } from './Profile'
import { Orb } from './Orb'
import { useWorkspace } from './useWorkspace'
import WritingAids, { LayoutMenu, Formatting } from './WritingAids'
import { layoutCommand, type Tool } from './workspace'
import { restoreWiki } from './context'
import { type Preferences, type Run, quickAIEnabled } from './local'
import type { Thought } from './Voice'
import type { SparkState } from './Sparks'
import type { Note } from './types'
import { enhanceQuick } from './quick'
import { inferKind, type WritingKind, type WritingTag } from './writingContext'
import { useWritingContext } from './useWritingContext'
import { writingIntent } from './writingIntent'
import { reviewDraft } from './draftReview'
import { labelFor, writingCommand } from './writingCommands'
import '@fontsource/lora/latin-400.css'
import '@fontsource/lora/latin-400-italic.css'
import './notebook.css'

export type PageOptions = { title?: string; tags: string[] }
export type NotebookHandle = {
  replacement: (s: string) => void
  command: (s: string) => void
  escape: () => void
}
type Props = {
  ref: Ref<NotebookHandle>
  profile: Profile
  config: Preferences
  trace: (r: Run) => void
  notes: Note[]
  initialKind?: WritingKind
  thought?: Thought
  edit: (value: string) => void
  phase: string
  visual: SparkState
  commandMic: boolean
  level: number
  live: string
  error?: string
  record: (command: boolean | 'replace') => void
  stop: () => void
  dismiss: () => void
  draft: (style: Style, kind: WritingKind, edit?: string) => void
  undo: () => void
  restore: () => void
  save: (text: string, kind: WritingKind, page: PageOptions) => void
}
const modes = [
  { id: 'note', icon: FileText, name: 'Note', save: 'Save note' },
  { id: 'journal', icon: BookOpen, name: 'Journal', save: 'Add to journal' },
  { id: 'blog', icon: PenLine, name: 'Blog post', save: 'Save draft' },
] as const
const prefKey = (kind: WritingKind) => 'dayleaf-writing-tone-v1-' + kind
function remembered(kind: WritingKind) {
  try {
    return styles.find((s) => s === localStorage.getItem(prefKey(kind)))
  } catch {
    return undefined
  }
}

function Elapsed() {
  const [seconds, set] = useState(0)
  useEffect(() => {
    const start = performance.now()
    const timer = setInterval(() => set(Math.floor((performance.now() - start) / 1000)), 500)
    return () => clearInterval(timer)
  }, [])
  return (
    <span className="nb-clock">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </span>
  )
}

const Live = memo(function Live({ text, blog }: { text: string; blog: boolean }) {
  const end = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const scroller = end.current?.closest('.nb-paper')
    if (scroller && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 110)
      scroller.scrollTop = scroller.scrollHeight
  }, [text])
  // No rich parsing, tool execution or Markdown serialization per token.
  return (
    <div
      className="notebook-live"
      aria-label={blog ? 'Draft in progress' : 'Provisional transcript'}
    >
      {text
        .split(/\n{2,}/)
        .map((s, i) =>
          /^#{1,3} /.test(s) ? <h2 key={i}>{s.replace(/^#+ /, '')}</h2> : <p key={i}>{s}</p>,
        )}
      <span ref={end} />
    </div>
  )
})

function PageTitle({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (s: string) => void
  disabled: boolean
}) {
  const field = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = field.current!
    const resize = () => {
      el.style.height = 'auto'
      el.style.height = el.scrollHeight + 'px'
    }
    resize()
    window.addEventListener('resize', resize)
    document.fonts.ready.then(resize)
    return () => window.removeEventListener('resize', resize)
  }, [value])
  return (
    <textarea
      rows={1}
      ref={field}
      maxLength={88}
      aria-label="Page title"
      placeholder="Untitled"
      readOnly={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          document.querySelector<HTMLElement>('.nb-page .ProseMirror')?.focus()
        }
      }}
    />
  )
}

export default function Notebook(p: Props) {
  const { thought, profile, phase, live } = p
  const text = thought?.text || ''
  const active = phase !== 'idle'
  const busy = phase === 'writing'
  const mic = phase === 'listening'
  const [fix, setFix] = useState<{
    doc: object
    from: number
    to: number
    phrase: string
    replacement?: string
  }>()
  const [voice, setVoice] = useState(false)
  const [panel, setPanel] = useState<
    'tone' | 'commands' | 'tag' | 'discard' | 'mode' | 'format' | 'layout' | 'revise' | 'save'
  >()
  const [destination, setDestination] = useState<WritingKind>('note')
  const [expand, setExpand] = useState(false)
  const [clipEnded, setClipEnded] = useState(false)
  useEffect(() => {
    if (!mic) {
      setClipEnded(false)
      return
    }
    const timer = setTimeout(() => setClipEnded(true), 20500)
    return () => clearTimeout(timer)
  }, [mic])
  const [opened, openTool] = useState<Tool>()
  const capturing = !p.commandMic && (mic || phase === 'transcribing' || phase === 'requesting')
  const glance = capturing && !expand
  const [mode, setMode] = useState<WritingKind>(() => p.initialKind || inferKind(text))
  const [picked, setPicked] = useState(!!p.initialKind)
  const [fromModel, setFromModel] = useState(false)
  function select(kind: WritingKind) {
    setPicked(true)
    setMode(kind)
    setPanel(undefined)
    setFromModel(false)
    openTool(undefined)
  }
  const [customTitle, setTitle] = useState<string>()
  const [manual, addManual] = useState<string[]>([])
  const [hidden, setHidden] = useState<string[]>([])
  const [models, modelTags] = useState<string[]>([])
  const [tag, setTag] = useState('')
  const [choice, choose] = useState<Style>()
  const [memory, setMemory] = useState(() => remembered(mode))
  const [notice, message] = useState('')
  const [command, setCommand] = useState('')
  const [source, rememberSource] = useState<WritingKind>(mode)
  const [target, setTarget] = useState<WritingKind>('blog')
  const [instruction, instruct] = useState('')
  const kind: WritingKind = busy ? target : thought?.kind || mode
  const [warnings, setWarnings] = useState<string[]>([])
  useEffect(() => {
    if (!thought?.original) {
      setWarnings([])
      return
    }
    const source = thought.original
    const timer = setTimeout(
      () => setWarnings(reviewDraft(source, (thought.heading || '') + '\n' + text)),
      220,
    )
    return () => clearTimeout(timer)
  }, [thought?.original, thought?.heading, text])
  const format = modes.find((m) => m.id === kind)!
  const context = useWritingContext(text, kind, p.notes)
  const date = useMemo(
    () =>
      new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }),
    [],
  )
  const style = choice || memory || profile.style
  const journal = kind === 'journal'
  const view = useWorkspace({
    text,
    kind,
    config: p.config,
    related: context.related.length > 0,
    idle: !active && !voice && !panel && !opened,
    report: p.trace,
    message,
    firstPass: !picked || !!thought?.recorded,
  })
  const seeTags = view.has('tags') && (!journal || view.layout.show.includes('tags'))
  const extras = !view.focus && (!journal || view.visible.some((id) => id !== 'tags' || seeTags))

  // Only classify the first unstructured thought. User activity locks the
  // layout before the asynchronous answer can change the writing surface.
  useEffect(() => {
    if (!text || picked || busy || !quickAIEnabled(p.config)) return
    const controller = new AbortController()
    writingIntent(text, p.config, controller.signal, (r) => latest.current.trace(r)).then(
      (result) => {
        if (controller.signal.aborted || !result) return
        setMode(result)
        setFromModel(true)
      },
    )
    return () => controller.abort()
  }, [picked, p.config, busy, text])
  useEffect(() => {
    if (!capturing) setExpand(false)
  }, [capturing])
  const heading = busy && kind === 'blog' && live ? /^#\s+([^\n]+)/.exec(live) : null
  const title =
    customTitle ?? (kind === 'journal' ? date : heading?.[1] || thought?.heading || context.title)
  const streamed = live.slice(heading?.[0].length || 0).trimStart()
  const wordCount = useMemo(() => text.match(/\S+/g)?.length || 0, [text])
  const latest = useRef(p)
  latest.current = p
  const pending = useRef(text)
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: false, linkOnPaste: false } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Markdown,
      Placeholder.configure({ placeholder: 'Speak a thought, or start writing…' }),
    ],
    content: text,
    contentType: 'markdown',
    editorProps: {
      attributes: { role: 'textbox', 'aria-label': 'Captured thought', 'aria-multiline': 'true' },
    },
    onUpdate({ editor }) {
      const value = restoreWiki(editor.getMarkdown())
      pending.current = value
      setPicked(true)
      latest.current.edit(value)
    },
  })
  useLayoutEffect(() => {
    if (!editor) return
    if (editor.isEditable === busy) editor.setEditable(!busy, false)
    if (pending.current === text) return
    pending.current = text
    editor.commands.setContent(text, { contentType: 'markdown', emitUpdate: false })
  }, [text, editor, busy])
  useEffect(() => {
    setMemory(remembered(kind))
  }, [kind])
  useEffect(() => {
    if (!panel) return
    const away = (e: PointerEvent) => {
      if (!(e.target as Element)?.closest('.nb-popover, [aria-expanded]')) setPanel(undefined)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [panel])
  // At most one optional pass on a completed recording.
  // Never send a graph neighbor, tentative fragment or series of keystrokes.
  useEffect(() => {
    modelTags([])
    if (!text || !thought?.recorded || !quickAIEnabled(p.config)) return
    const control = new AbortController()
    const timer = setTimeout(async () => {
      const tags = await enhanceQuick('Tags', text, p.config, control.signal, (r) =>
        latest.current.trace(r),
      )
      if (!control.signal.aborted) modelTags(tags)
    }, 350)
    return () => {
      clearTimeout(timer)
      control.abort()
    }
  }, [thought, p.config, text])

  const chips: WritingTag[] = []
  function offer(t: WritingTag) {
    if (!hidden.includes(t.value) && !chips.some((a) => a.value === t.value)) chips.push(t)
  }
  context.tags.filter((t) => t.reason !== 'Tagged in your draft').forEach(offer)
  if (kind === 'blog') offer({ value: 'draft', kind: 'topic', reason: 'Unpublished post' })
  for (const value of models)
    if (chips.length < 6)
      offer({ value, kind: 'topic', reason: 'Suggested by the local text model' })
  manual.forEach((value) => offer({ value, kind: 'topic', reason: 'Added by you' }))
  function addTag(raw: string) {
    const value = labelFor(raw)
    if (!value) {
      message('Use letters, numbers or hyphens for a tag.')
      return
    }
    if (!seeTags) view.adjust({ op: 'show', tools: ['tags'] })
    setHidden((old) => old.filter((t) => t !== value))
    addManual((old) => [...new Set([...old, value])])
    setTag('')
    setPanel(undefined)
    message('')
  }
  function persist(s?: Style) {
    try {
      if (s) localStorage.setItem(prefKey(kind), s)
      else localStorage.removeItem(prefKey(kind))
      setMemory(s)
      if (!s) choose(undefined)
      message(
        s
          ? 'Remembered for ' + format.name.toLowerCase() + 's on this device.'
          : 'Style preference cleared.',
      )
    } catch {
      message('Couldn’t save a preference on this device.')
    }
  }
  function draft(as: WritingKind = 'blog', edit?: string) {
    if (!text.trim()) return
    setPicked(true)
    setPanel(undefined)
    setVoice(false)
    openTool(undefined)
    setTarget(as)
    if (!thought?.draft) rememberSource(mode)
    message('')
    p.draft(style, as, edit)
    instruct('')
  }
  function restore() {
    setMode(source)
    setPanel(undefined)
    p.restore()
  }
  function save(as = kind) {
    if (!text.trim()) return
    const labels = (!seeTags ? [] : chips)
      .filter((t) => t.kind !== 'intent' || as === kind)
      .map((t) => t.value)
    if (as !== kind && !hidden.includes(as)) labels.unshift(as)
    p.save(text.trim(), as, {
      title: as === 'journal' ? customTitle : title,
      tags: [...new Set(labels)],
    })
  }
  function apply(input: string) {
    setPanel(undefined)
    setCommand('')
    message('')
    if (/^(?:back to writing|close quiz|stop studying)[.!?]?$/i.test(input.trim())) {
      openTool(undefined)
      view.adjust({ op: 'hide', tools: ['review'] })
      return
    }
    const layout = layoutCommand(input)
    if (layout) {
      openTool(layout.op === 'show' && layout.tools.includes('review') ? 'review' : undefined)
      view.adjust(layout)
      if (layout.op === 'show') setVoice(false)
      return
    }
    if (fix) {
      setFix(undefined)
      return
    }
    const cmd = writingCommand(input)
    switch (cmd.action) {
      case 'title':
        setTitle(cmd.value)
        break
      case 'tag':
        addTag(cmd.value)
        break
      case 'style':
        choose(cmd.style)
        if (cmd.remember) persist(cmd.style)
        break
      case 'remember':
        persist(style)
        break
      case 'forget':
        persist()
        break
      case 'kind':
        if (!thought?.draft) select(cmd.kind)
        break
      case 'draft':
        draft()
        break
      case 'revise':
        draft(kind, cmd.value)
        break
      case 'undo':
        if (thought?.prior) p.undo()
        break
      case 'restore':
        if (thought?.draft) restore()
        break
      case 'save':
        if (!text.trim()) {
          message('Add a few words before saving.')
          break
        }
        setVoice(false)
        setDestination(cmd.kind ?? kind)
        setPanel('save')
        break
      case 'voice':
        setVoice(true)
        break
      case 'page':
        setVoice(false)
        break
      default:
        setPanel('commands')
        message('Try a command below.')
    }
  }
  const unsaved = !!(text.trim() || thought?.original || customTitle?.trim() || manual.length)
  const exit = () => {
    if (active) {
      p.stop()
      return
    }
    if (unsaved) setPanel('discard')
    else p.dismiss()
  }
  // These shortcuts normally navigate or save the underlying workspace.
  // Capture before the editor or app can process them, even with focus on a
  // toolbar button. Never interrupt a recording or pending phrase review.
  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!event.metaKey && !event.ctrlKey) return
    const key = event.key.toLowerCase()
    if (key === 'enter' ? !event.shiftKey : !['k', 'o', 'j', 's'].includes(key)) return
    if (key !== 's' && !unsaved && !active && !fix) return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat || event.isComposing || active || fix) return
    if (key === 's') apply('save')
    else exit()
  })
  useLayoutEffect(() => {
    window.addEventListener('keydown', shortcut, true)
    return () => window.removeEventListener('keydown', shortcut, true)
  }, [])
  const protectPage = unsaved || active
  useLayoutEffect(() => {
    if (!protectPage) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [protectPage])
  function replaceByVoice() {
    const selection = editor?.state.selection
    if (!editor || !selection || selection.empty || !selection.$from.sameParent(selection.$to)) {
      message('Select a phrase within one paragraph and try again.')
      setPanel(undefined)
      return
    }
    const { from, to } = selection
    setPanel(undefined)
    message('')
    setFix({ doc: editor.state.doc, from, to, phrase: editor.state.doc.textBetween(from, to) })
    p.record('replace')
  }
  useEffect(() => {
    if (fix && (fix.doc !== editor?.state.doc || (!active && !fix.replacement))) setFix(undefined)
  }, [fix, editor, text, active])
  function replacement(s: string) {
    if (!editor || !fix || editor.state.doc !== fix.doc) {
      message('The passage changed. Select it again to replace it.')
      return
    }
    setVoice(false)
    setFix({ ...fix, replacement: s })
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('.nb-fix')?.scrollIntoView({ block: 'nearest' }),
    )
  }
  function acceptReplacement() {
    if (!editor || !fix?.replacement || editor.state.doc !== fix.doc) return
    // Speech is literal text, even when it looks like Markdown or a command.
    editor.view.dispatch(
      editor.state.tr.insertText(fix.replacement, fix.from, fix.to).scrollIntoView(),
    )
    setFix(undefined)
    editor.commands.focus()
  }
  useImperativeHandle(p.ref, () => ({
    command: apply,
    replacement,
    escape() {
      if (panel) setPanel(undefined)
      else if (fix) setFix(undefined)
      else if (voice) setVoice(false)
      else exit()
    },
  }))
  const toggle = (which: typeof panel) => setPanel(panel === which ? undefined : which)
  const action = mic
    ? 'Stop recording'
    : busy
      ? 'Stop generating'
      : active
        ? 'Cancel'
        : 'Record dictation'
  const status = mic
    ? fix
      ? 'Listening for new words'
      : p.commandMic
        ? 'Listening for a command'
        : 'Listening'
    : busy
      ? 'Writing…'
      : phase === 'speaking'
        ? 'Speaking'
        : phase === 'transcribing'
          ? 'Transcribing'
          : active
            ? 'Opening mic'
            : 'Dictate'
  const disabled = active || !!fix || !text.trim()
  return (
    <div
      onPointerDownCapture={() => setPicked(true)}
      onKeyDownCapture={() => setPicked(true)}
      className={
        'voice-world nb-world' +
        (glance ? ' nb-glance' : '') +
        (journal ? ' nb-diary' : '') +
        (profile.silver ? ' silver' : '') +
        (profile.still ? ' still' : '') +
        (voice ? ' nb-voice' : '')
      }
    >
      <header className="nb-sky">
        <Sky />
        <span
          role="status"
          style={{
            position: 'absolute',
            clipPath: 'inset(50%)',
            width: 1,
            height: 1,
            overflow: 'hidden',
          }}
        >
          {!voice && active ? status : ''}
        </span>
        <div className="nb-brand">
          <Wordmark />
          <span>
            <LockKeyhole size={13} /> On device
          </span>
        </div>
        <div className="nb-talking">
          <Orb
            charm={profile.charm}
            eyes={profile.eyes}
            state={p.visual}
            active={active}
            level={profile.still ? 0 : p.level}
            blocked={!!p.error}
          />
          <div className="nb-head-actions">
            <button
              className={'nb-mic' + (mic ? ' listening' : '')}
              aria-label={action}
              title={action + ' · ⇧⌘Space'}
              onClick={() => {
                setPanel(undefined)
                message('')
                active ? p.stop() : p.record(false)
              }}
            >
              {active ? <Square size={13} fill="currentColor" /> : <Mic size={17} />} {status}{' '}
              {mic && <Elapsed />}
            </button>
            {!active && (
              <button
                className="nb-command"
                aria-label="Voice command"
                title="Voice command"
                onClick={() => {
                  setPanel(undefined)
                  message('')
                  p.record(true)
                }}
              >
                <AudioLines size={18} />
                Command
              </button>
            )}
            {!active && (
              <button
                className="nb-help"
                aria-label="Writing commands"
                aria-expanded={panel === 'commands'}
                onClick={() => toggle('commands')}
              >
                <ChevronDown size={16} />
              </button>
            )}
          </div>
        </div>
        <div className="nb-close">
          <button
            onClick={() => {
              setVoice(!voice)
              setPanel(undefined)
            }}
          >
            {voice ? <BookOpen size={16} /> : <AudioLines size={16} />}
            {voice ? 'Show page' : 'Voice only'}
          </button>
          <button aria-label="Dismiss answer" title="Close notebook" onClick={exit}>
            <X size={19} />
          </button>
        </div>
        {panel === 'commands' && (
          <form
            className="nb-popover nb-commands"
            onSubmit={(e) => {
              e.preventDefault()
              apply(command)
            }}
          >
            <strong>Writing commands</strong>
            <small>Say one with Command, or type it here.</small>
            <input
              autoFocus
              aria-label="Writing command"
              placeholder="Title this …"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
            />
            {[
              'Polish this',
              'Make it shorter',
              'Show my outline and tasks',
              'Quiz me',
              'Just my words',
              'Make it reflective',
              'Tag this inspiration',
              'Remember this style',
              'Draft a blog post',
            ].map((s) => (
              <button type="button" key={s} onClick={() => apply(s)}>
                {s}
              </button>
            ))}
          </form>
        )}
        {panel === 'save' && (
          <div className="nb-popover nb-discard" role="dialog" aria-label="Review save">
            <strong>{modes.find((m) => m.id === destination)?.save}?</strong>
            <small>
              {destination === 'journal'
                ? 'Append to today’s journal.'
                : destination === 'blog'
                  ? 'Keep a private draft in Writing.'
                  : 'Create a new note in this workspace.'}
            </small>
            <button autoFocus onClick={() => setPanel(undefined)}>
              Keep writing
            </button>
            <button className="nb-draft" disabled={disabled} onClick={() => save(destination)}>
              Confirm save
            </button>
          </div>
        )}
        {panel === 'discard' && (
          <div className="nb-popover nb-discard" role="dialog" aria-label="Close notebook">
            <strong>Discard this page?</strong>
            <small>Your changes haven’t been saved.</small>
            <button onClick={() => setPanel(undefined)}>Keep writing</button>
            <button onClick={p.dismiss}>Discard</button>
          </div>
        )}
        {voice && (
          <p role="status" className="nb-only">
            {p.error || notice || (active ? status : 'Your page is still here.')}
          </p>
        )}
      </header>
      <section className="nb-book" hidden={voice}>
        <div className="nb-toolbar">
          <button
            className="nb-kind"
            aria-expanded={panel === 'mode'}
            aria-label="Writing view"
            title={fromModel ? 'View suggested by d1' : 'Writing view'}
            disabled={busy || !!thought?.draft}
            onClick={() => toggle('mode')}
          >
            <format.icon size={16} />
            {format.name}
            {fromModel && <Sparkles size={13} />}
            {!busy && !thought?.draft && <ChevronDown size={15} />}
          </button>
          {panel === 'mode' && (
            <div className="nb-popover nb-tabs">
              {modes.map(({ id, name, icon: Icon }) => (
                <button key={id} aria-pressed={kind === id} onClick={() => select(id)}>
                  <Icon size={16} />
                  {name}
                </button>
              ))}
            </div>
          )}
          {glance ? (
            <button onClick={() => setExpand(true)}>
              <PenLine size={15} />
              Edit page
            </button>
          ) : (
            <>
              {!busy && (
                <button
                  className="nb-toggle"
                  aria-label="Formatting"
                  onMouseDown={(e) => e.preventDefault()}
                  title="Formatting"
                  aria-expanded={panel === 'format'}
                  onClick={() => toggle('format')}
                >
                  <Type size={17} />
                </button>
              )}
              {!busy && (
                <button
                  className="nb-toggle"
                  aria-label="Personalize view"
                  title="Personalize view"
                  aria-expanded={panel === 'layout'}
                  onClick={() => toggle('layout')}
                >
                  <Ellipsis size={18} />
                </button>
              )}
              {panel === 'layout' && (
                <LayoutMenu
                  view={view}
                  close={() => {
                    openTool(undefined)
                    setPanel(undefined)
                  }}
                />
              )}
              {panel === 'format' && (
                <div className="nb-popover nb-format">
                  <Formatting editor={editor} />
                  <button
                    disabled={active}
                    title="Replace selection by voice"
                    aria-label="Replace selection by voice"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={replaceByVoice}
                  >
                    <Mic size={17} />
                  </button>
                </div>
              )}
              <div className="nb-save">
                <span>
                  {wordCount} {wordCount === 1 ? 'word' : 'words'}
                </span>
                <button disabled={disabled} onClick={() => save()}>
                  <Check size={16} />
                  {format.save}
                </button>
              </div>
            </>
          )}
        </div>
        <div className="nb-paper">
          {glance ? (
            <article className="nb-glancing">
              <small role="status">
                {clipEnded
                  ? 'Still recording · Stop for the full transcript'
                  : phase === 'transcribing'
                    ? 'Finishing your words'
                    : live
                      ? 'Live transcript'
                      : 'Speak when you’re ready'}
              </small>
              {text && <p>{editor?.getText().slice(-320)}</p>}
              {live && <Live text={live} blog={false} />}
            </article>
          ) : (
            <article className={'nb-page nb-' + kind}>
              {(p.error || notice) && (
                <div className="nb-notice" role="status">
                  {p.error || notice}
                </div>
              )}
              {thought?.recorded && /\btranscribe the audio[.!?]?$/i.test(text) && (
                <div className="nb-notice" role="status">
                  Check the last words. The model may have repeated its instructions.
                </div>
              )}
              {journal && (
                <div className="nb-day">
                  {new Date().toLocaleDateString(undefined, { weekday: 'long' })}
                </div>
              )}
              {thought?.draft && !busy && (
                <details className="nb-original">
                  <summary>
                    {warnings.length ? 'Review possible changes · ' : 'Compare with '}your original
                  </summary>
                  {warnings.map((w) => (
                    <p key={w}>{w}</p>
                  ))}
                  <div>{thought.original}</div>
                </details>
              )}
              {fix?.replacement && (
                <div className="nb-fix" role="group" aria-label="Review voice correction">
                  <del>{fix.phrase}</del> <ins>{fix.replacement}</ins>
                  <div>
                    <button onClick={() => setFix(undefined)}>Keep original</button>
                    <button onClick={acceptReplacement}>Replace selection</button>
                  </div>
                </div>
              )}
              <PageTitle value={title} onChange={setTitle} disabled={busy} />
              {seeTags && (
                <div className="nb-tags">
                  {chips.map((t) => {
                    const Icon =
                      t.kind === 'intent'
                        ? format.icon
                        : t.kind === 'place'
                          ? MapPin
                          : t.kind === 'context'
                            ? Network
                            : Hash
                    return (
                      <button
                        key={t.value}
                        data-kind={t.kind}
                        title={t.reason + ' · Remove'}
                        aria-label={'Remove tag ' + t.value}
                        onClick={() => setHidden((old) => [...old, t.value])}
                      >
                        <Icon size={14} />
                        {t.kind === 'intent' ? format.name : t.value}
                        <X size={11} />
                      </button>
                    )
                  })}
                  {panel === 'tag' ? (
                    <form
                      className="nb-popover nb-add"
                      onSubmit={(e) => {
                        e.preventDefault()
                        addTag(tag)
                      }}
                    >
                      <input
                        autoFocus
                        value={tag}
                        aria-label="New tag"
                        placeholder="New tag"
                        onChange={(e) => setTag(e.target.value)}
                      />
                    </form>
                  ) : (
                    <button
                      aria-label="Add tag"
                      title="Add tag"
                      aria-expanded={false}
                      onClick={() => setPanel('tag')}
                    >
                      <Plus size={15} />
                    </button>
                  )}
                </div>
              )}
              <div hidden={busy && !!live}>
                <EditorContent editor={editor} />
              </div>
              {live && <Live text={streamed} blog={busy} />}
            </article>
          )}
        </div>
        {!glance && !busy && (extras || thought?.draft) && (
          <footer className="nb-footer">
            {extras && (
              <WritingAids
                view={view}
                related={context.related}
                editor={editor}
                text={text}
                edit={p.edit}
                opened={opened}
                open={openTool}
              />
            )}
            <button
              className="nb-tone"
              aria-expanded={panel === 'tone'}
              onClick={() => toggle('tone')}
            >
              <WandSparkles size={16} />
              {style}
              <ChevronDown size={14} />
            </button>

            <div className="flex" />
            {thought?.draft && (
              <button disabled={active} onClick={restore}>
                <RotateCcw size={15} />
                Restore original
              </button>
            )}
            <button
              className={thought?.draft ? 'nb-draft' : 'nb-edit'}
              disabled={disabled}
              aria-label="Revise writing"
              aria-expanded={panel === 'revise'}
              onClick={() => toggle('revise')}
            >
              <Sparkles size={15} />
              <span>Revise</span>
            </button>
            {!thought?.draft && (
              <button className="nb-draft" disabled={disabled} onClick={() => draft()}>
                <Sparkles size={16} />
                Draft blog post
              </button>
            )}
            {panel === 'revise' && (
              <form
                className="nb-popover nb-revision"
                onSubmit={(e) => {
                  e.preventDefault()
                  draft(kind, instruction.trim())
                }}
              >
                <strong>What would you change?</strong>
                <input
                  autoFocus
                  maxLength={200}
                  aria-label="Revision request"
                  placeholder="Keep the story, shorten the intro…"
                  value={instruction}
                  onChange={(e) => instruct(e.target.value)}
                />
                <button type="submit" className="nb-draft">
                  {instruction.trim() ? 'Revise on device' : 'Polish this'}
                </button>
                {['Make it shorter', 'Keep my voice and fix the grammar'].map((s) => (
                  <button key={s} type="button" onClick={() => draft(kind, s)}>
                    {s}
                  </button>
                ))}
                {thought?.prior && (
                  <button
                    type="button"
                    onClick={() => {
                      setPanel(undefined)
                      p.undo()
                    }}
                  >
                    Undo last revision
                  </button>
                )}
              </form>
            )}
            {panel === 'tone' && (
              <div className="nb-popover nb-styles">
                <strong>Writing style</strong>
                <small>Choose a voice for your next draft.</small>
                {styles.map((s) => (
                  <button key={s} aria-pressed={s === style} onClick={() => choose(s)}>
                    {s}
                    {context.style === s && <small>Suggested</small>}
                    {style === s && <Check size={15} />}
                  </button>
                ))}
                <button
                  className="nb-remember"
                  onClick={() => persist(memory === style ? undefined : style)}
                >
                  {memory === style ? 'Forget this style' : 'Remember this style'}
                </button>
              </div>
            )}
          </footer>
        )}
      </section>
    </div>
  )
}
