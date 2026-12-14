import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Notebook, { type NotebookHandle, type PageOptions } from './Notebook'
import { planDraft } from './draftReview'
import type { WritingKind } from './writingContext'
import { decide, eligible, toolFor, type ToolName } from './ensemble'
import type { SparkState } from './Sparks'
import { BudgetExceeded } from './latency'
import { enhanceQuick } from './quick'
import { createPortal } from 'react-dom'
import {
  ArrowUp,
  ArrowUpRight,
  ArrowRight,
  AudioLines,
  BookOpen,
  Keyboard,
  Mic,
  ShieldCheck,
  Square,
  X,
  Check,
  CircleHelp,
  Bell,
  SlidersHorizontal,
  Network,
  ChevronRight,
  Sparkles,
  ListChecks,
  FileAudio,
  PencilLine,
  LoaderCircle,
} from 'lucide-react'
import type { Note } from './types'
import { type Profile, Sky, Wordmark } from './Profile'
import { Orb } from './Orb'
import { DesktopStatus } from './DesktopModels'
import { modelHint } from './desktopSession'
import { type VoiceCommand, parseCommand } from './voiceCommands'
import { type RecallMatch, isRecall, recall, chooseMatch } from './recall'
import { previewRate } from './partial'
import { startRecording, type Recording, transcribe, speakLocal, hasLocalVoice } from './recorder'
import { acceptTask, tasks, summarize } from './context'
import {
  decisionRoute,
  quickAIEnabled,
  createTrace,
  routeFor,
  type Preferences,
  type Run,
} from './local'
import { runAgent } from './agent'
import { remember, suggest, type Vocabulary } from './vocabulary'
import { icons } from './demo'
type Props = {
  saveCapture: (text: string, kind: 'note' | 'journal' | 'blog', page?: PageOptions) => void
  profile: Profile
  home: boolean
  canForward: boolean
  settings: () => void
  note: Note
  notes: Note[]
  recent: string[]
  go: (n: Note) => void
  run: (c: VoiceCommand) => void
  config: Preferences
  trace: (r: Run) => void
  mount: HTMLDivElement | null
  dock: HTMLDivElement | null
  dialog: string
  vocab: Vocabulary
  updateVocab: (v: Vocabulary) => void
  reminder: boolean
  vault: boolean
  dirty: number
  error: string
}
type Pending = {
  cmd: VoiceCommand
  stamp: Note
  description: string
  phrase?: string
  target?: string
  learned?: boolean
  byD1?: boolean
  tool?: ToolName
  request?: string
  snapshot?: Note[]
}
type Reply = {
  capture?: Thought
  heard: string
  answer: string
  pending?: Pending
  matches?: RecallMatch[]
  help?: boolean
  proposals?: string[]
  summary?: string
  modelError?: boolean
  blocked?: boolean
}
export type Thought = {
  text: string
  draft?: boolean
  original?: string
  heading?: string
  recorded?: boolean
  kind?: WritingKind
  prior?: Pick<Thought, 'text' | 'kind' | 'heading'>
}
const actions = [
  'Find my drafts about Liquid models',
  'Show my tasks',
  'Open graph',
  'New note called Weekend plans',
  'Read this note',
  'Dictate a thought for today.',
  'Remind me to call Sam tomorrow at 4 pm',
  'Tag this note ideas',
  'Show Geek mode',
  'Open publish preview',
  'Brain dump',
  'Lock in',
  'Voice profile',
  'Command memory',
]
const nameOf = (note: Note) => note.title || 'Untitled'
function review(cmd: VoiceCommand, p: Props): Pending | undefined {
  const { action, value } = cmd
  const stamp = p.note
  const target = '“' + nameOf(stamp) + '”'
  let description = ''
  if (action === 'task' || action === 'remind') {
    const line = acceptTask('Remind me to ' + value, 0).replace('Remind me to ', '')
    const when = tasks({ ...stamp, body: line })[0]?.remindAt
    description =
      'Add “' +
      value +
      '” to ' +
      target +
      '?' +
      (when
        ? ' Reminder set for ' + new Date(when).toLocaleString() + ', while Flow is open.'
        : action === 'remind'
          ? ' I couldn’t find a date. This will be a task without a reminder.'
          : '')
    cmd = { action, value: line }
  } else
    switch (action) {
      case 'new':
        description = value ? 'Create a note called “' + value + '”?' : 'Create a blank note?'
        break
      case 'capture':
        description = 'Save this as a new note?\n' + value
        break
      case 'append':
        description = 'Add this to ' + target + '?\n' + value
        break
      case 'tag':
        description = 'Add #' + value + ' to ' + target + '?'
        break
      case 'save':
        description = p.vault
          ? 'Save all ' + p.dirty + ' changed notes to this vault?'
          : 'Save your personal notes on this device?'
        break
      case 'favorite':
        description = (value === 'hide' ? 'Unstar ' : 'Star ') + target + '?'
        break
      case 'daily':
        description = 'Open today’s daily note and create it if needed?'
        break
      default:
        return
    }
  return { cmd, stamp, description, snapshot: action === 'save' ? p.notes : undefined }
}
type Phase =
  | 'idle'
  | 'requesting'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking'
  | 'choosing'
  | 'tool'
  | 'writing'
  | 'searching'
export default function Voice(p: Props) {
  const { note, notes, profile, config } = p
  const [typing, setTyping] = useState(!profile.voice)
  const [reply, show] = useState<Reply>()
  const [input, setInput] = useState('')
  const [level, meter] = useState(0)
  const voiceTools = !!(profile.tools && routeFor(config, 'Text').tools && config.maxSteps > 1)
  const [phase, setPhase] = useState<Phase>('idle')
  const [memo, setMemo] = useState(false)
  const [mode, changeMode] = useState<'Brain dump' | 'Journal' | 'Blog post'>('Brain dump')
  const [follow, setFollow] = useState(false)
  const notebook = useRef<NotebookHandle>(null)
  const [live, setLive] = useState('')
  const [commandMic, setCommandMic] = useState(false)
  // One paint per frame. A cancelled request cannot publish a queued fragment.
  const revision = useRef(0)
  function stream(signal: AbortSignal) {
    const session = ++revision.current
    let frame = 0,
      value = ''
    return (text: string) => {
      value = text
      if (signal.aborted || frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        if (!signal.aborted && revision.current === session) setLive(value)
      })
    }
  }
  const record = useRef<Recording | undefined>(undefined)
  const control = useRef(new AbortController())
  const field = useRef<HTMLInputElement>(null)
  const upload = useRef<HTMLInputElement>(null)
  const lastAsk = useRef<{ note: Note; turn: string }>({ note, turn: '' })
  const latest = useRef(p)
  latest.current = p
  const atHome = p.home && !p.dialog
  const current = useRef({ note, config, dialog: p.dialog, home: p.home })
  function abort() {
    control.current.abort()
    record.current?.cancel()
    record.current = undefined
  }
  function reset() {
    abort()
    revision.current++
    setLive('')
    setCommandMic(false)
    if (phase === 'choosing') show(undefined)
    setPhase('idle')
    setFollow(false)
    meter(0)
  }
  function dismiss() {
    reset()
    show(undefined)
    setInput('')
    setMemo(false)
  }
  function begin() {
    reset()
    control.current = new AbortController()
    return control.current.signal
  }
  function keyboard() {
    reset()
    setTyping(true)
    requestAnimationFrame(() => field.current?.focus())
  }
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) reset()
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (notebook.current) {
          if (phase !== 'idle') reset()
          else notebook.current.escape()
          return
        }
        dismiss()
        setTyping(!profile.voice)
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'Space' && !e.repeat) {
        e.preventDefault()
        if (record.current) record.current.stop()
        else if (phase === 'idle') void listen()
        else reset()
      }
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('keydown', escape)
    }
  })
  useEffect(() => abort, [])
  useLayoutEffect(() => {
    const before = current.current
    current.current = { note, config, dialog: p.dialog, home: p.home }
    if (before.note.id !== note.id || before.dialog !== p.dialog || before.home !== p.home) {
      dismiss()
      setTyping(!profile.voice)
      lastAsk.current = { note, turn: '' }
    } else if (before.note !== note || before.config !== config) {
      // Editing a page in the dock invalidates answers based on its old text.
      // Keep a separate recording or an unsaved dictation intact.
      if (
        phase === 'thinking' ||
        phase === 'tool' ||
        phase === 'choosing' ||
        (phase === 'writing' && !reply?.capture) ||
        reply?.summary !== undefined
      ) {
        reset()
        show(undefined)
      }
    }
  }, [note, config, p.dialog, p.home])
  function run(action: VoiceCommand['action'], value = '') {
    dismiss()
    p.run({ action, value })
  }
  function open(n: Note) {
    const fresh = latest.current.notes.find((x) => x.id === n.id)
    dismiss()
    if (fresh) latest.current.go(fresh)
  }
  function confirm(learn = false) {
    const pending = reply?.pending
    if (!pending) return
    const { cmd, stamp, phrase, target, snapshot } = pending
    if (latest.current.note !== stamp || (snapshot && snapshot !== latest.current.notes)) {
      reset()
      show({
        heard: '',
        blocked: true,
        answer: 'Your notes changed. Please ask again to review the latest version.',
      })
      return
    }
    if (phrase && target && (learn || pending.learned)) {
      const before = latest.current.vocab
      const after = remember(before, phrase, target)
      if (after === before) {
        reset()
        show({
          heard: '',
          blocked: true,
          answer: 'I couldn’t save that phrase. Choose another in Command memory.',
        })
        return
      }
      p.updateVocab(after)
    }
    if (pending.tool) {
      if (!voiceTools) {
        reset()
        show({ heard: '', blocked: true, answer: 'Note tools are off for this model or profile.' })
        return
      }
      void ask(pending.request || target || '', begin(), pending.tool)
      return
    }
    if (cmd.action === 'help') {
      help()
      return
    }
    run(cmd.action, cmd.value)
  }
  function prepare(mode: 'Brain dump' | 'Journal' | 'Blog post') {
    dismiss()
    changeMode(mode)
    setMemo(true)
  }
  function keep(kind: 'note' | 'journal' | 'blog') {
    if (!reply?.capture?.text.trim()) return
    dismiss()
    latest.current.saveCapture(reply.capture.text.trim(), kind)
  }
  async function shape(style = profile.style, kind: WritingKind = 'blog', edit?: string) {
    const current = reply?.capture
    if (!current?.text.trim()) return
    const signal = begin()
    const route = routeFor(config, 'Text')
    const trace = createTrace(config, 'Text', route, 'draft', p.trace)
    setPhase('writing')
    try {
      const plan = planDraft(current.text, kind, style, edit)
      const preview = p.home ? stream(signal) : undefined
      const result = await runAgent({
        budget: 'draft',
        purpose: 'draft',
        verifyRoute: !!config.routes.Text,
        signal,
        config: { ...route, tools: false },
        context: plan.context,
        onText: preview && ((part) => preview(plan.compose(part, true))),
        onStep: trace.onStep,
        prompt: plan.prompt,
      })
      signal.throwIfAborted()
      const heading =
        !plan.scoped && p.home && kind === 'blog' ? /^#\s+([^\n]+)\n+/.exec(result.answer) : null
      const content = plan.compose(result.answer.slice(heading?.[0].length || 0).trim())
      if (!content) throw new Error('The draft was empty. Your words are still here.')
      trace.report('Done')
      revision.current++
      setLive('')
      await answer(
        {
          heard: '',
          answer: current.draft ? 'Here’s the revision.' : 'Here’s a first draft. Make it yours.',
          capture: {
            text: content,
            heading: heading?.[1] || current.heading,
            draft: true,
            kind,
            original: current.original ?? current.text,
            prior: current.draft
              ? { text: current.text, heading: current.heading, kind: current.kind }
              : undefined,
          },
        },
        signal,
      )
    } catch (e) {
      trace.report(
        signal.aborted ? 'Stopped' : e instanceof BudgetExceeded ? 'Timed out' : 'Failed',
      )
      if (!signal.aborted) {
        reset()
        show({
          heard: '',
          blocked: true,
          answer: 'I couldn’t draft that. ' + (e as Error).message,
          capture: current,
        })
      }
    }
  }
  function help() {
    reset()
    show({ heard: '', answer: 'Things you can say', help: true })
  }
  const next = useRef<(previous: Recording, count: number) => void>(() => {})
  next.current = (previous, count) => void listen(previous, count)
  async function answer(
    result: Reply,
    signal: AbortSignal,
    source?: Recording,
    count = 0,
    read = false,
  ) {
    if (signal.aborted) return
    show(result)
    setPhase('idle')
    setFollow(false)
    if (read || (profile.replies && hasLocalVoice())) {
      const text =
        result.answer.replace(/ \([a-z]+_[a-z]+\)$/, '') +
        (result.matches?.length
          ? ' ' + result.matches.map((m, i) => i + 1 + '. ' + nameOf(m.note)).join('. ')
          : '')
      setPhase('speaking')
      try {
        await speakLocal(text, signal)
      } catch (err) {
        if (!signal.aborted)
          show({ ...result, answer: read ? (err as Error).message : result.answer })
      }
      if (signal.aborted) return
      setPhase('idle')
    }
    // Only a successful mic turn can issue a short follow-up. Never re-open
    // after navigation, typed input, playback cancellation or a hidden tab.
    if (
      source &&
      profile.conversation &&
      count < 3 &&
      (result.matches?.length || result.pending || (!p.home && result.capture)) &&
      !signal.aborted &&
      !document.hidden
    ) {
      next.current(source, count + 1)
    }
  }
  async function submit(raw: string, source?: Recording, count = 0, dictation = false) {
    const heard = raw.trim()
    if (!heard) return
    const signal = begin()
    setInput('')
    setMemo(false)
    const respond = (r: Omit<Reply, 'heard'>, read = false) =>
      answer({ heard, ...r }, signal, source, count, read)
    const thought = (answer = 'Keep this as a note, journal entry or post?') =>
      respond({ answer, capture: { text: heard } })
    if (dictation)
      return thought(
        mode === 'Journal'
          ? 'Add this to today’s journal?'
          : mode === 'Blog post'
            ? 'Turn this into a blog draft?'
            : 'What would you like to make?',
      )
    const phrase = heard
      .toLowerCase()
      .replace(/[.!?]+$/, '')
      .trim()
    if (/^(cancel|never mind|nevermind|dismiss|no|stop)$/.test(phrase)) {
      dismiss()
      return
    }
    if (reply?.capture) {
      if (
        /^(save note|save as a note|keep this|save it as a note|add to (my )?journal|journal it|save journal entry|save draft|save)$/.test(
          phrase,
        )
      ) {
        show({ ...reply, answer: 'Check the words, then choose a save button below.' })
        return
      }
      if (/^(draft (a )?(blog )?post|turn (this|it) into a (post|blog))$/.test(phrase)) {
        return shape()
      }
      if (reply.capture.draft && phrase === 'restore original') {
        show({
          answer: 'Here are your words.',
          heard: '',
          capture: { text: reply.capture.original || '' },
        })
        return
      }
      show({
        ...reply,
        answer: 'Say “save note”, “add to journal” or “draft blog post”. Cancel to start over.',
      })
      return
    }
    if (
      /^(confirm|yes|yes please|do it|remember|remember that|confirm and remember)$/.test(phrase)
    ) {
      if (reply?.pending) {
        confirm(phrase.includes('remember'))
        return
      }
      if (reply?.matches?.length === 1) {
        open(reply.matches[0].note)
        return
      }
      return respond({ answer: 'There’s nothing waiting for confirmation.' })
    }
    if (reply?.matches) {
      const chosen = chooseMatch(
        reply.matches.map((m) => m.note),
        heard,
      )
      if (chosen !== undefined) {
        open(reply.matches[chosen].note)
        return
      }
    }
    if (/^(?:(?:show|open|change) )?(?:my )?(?:voice )?profile$/.test(phrase)) {
      p.settings()
      return
    }
    if (
      /^(?:(?:open|show|edit|manage) )?(?:my )?(?:command memory|vocabulary|voice shortcuts)$/.test(
        phrase,
      )
    ) {
      run('settings', 'Commands')
      return
    }
    if (/^(?:lock in|let['’]?s lock in|time to lock in)$/.test(phrase)) {
      run('focus')
      return
    }
    if (/^(?:brain dump|drop a thought|quick yap|let me yap)$/.test(phrase)) {
      prepare('Brain dump')
      return
    }
    if (/^(?:journal|new journal entry|let me journal)$/.test(phrase)) {
      prepare('Journal')
      return
    }
    if (/^(?:new blog post|draft a blog post|write a blog)$/.test(phrase)) {
      prepare('Blog post')
      return
    }
    if (/^(?:record|take|start)(?: a)? (?:voice note|voice memo|dictation)$/.test(phrase)) {
      prepare('Brain dump')
      return respond({
        answer: 'Press the mic to dictate a new note. You can review the transcript before saving.',
      })
    }
    const command = parseCommand(heard)
    const pending = review(command, p)
    if (pending) return respond({ answer: pending.description, pending })
    const { action, value } = command
    if (action === 'help') {
      if (value === 'hide') dismiss()
      else help()
      return
    }
    if (action === 'stopReading') {
      dismiss()
      return
    }
    if (action === 'read' || action === 'summarize') {
      const text = action === 'read' ? nameOf(note) + '. ' + note.body : summarize(note.body)
      const immediate = respond(
        {
          answer: text || 'There is no text to summarize.',
          summary: action === 'summarize' ? '' : undefined,
        },
        action === 'read',
      )
      if (text && action === 'summarize' && quickAIEnabled(config)) {
        // Keep the spoken summary intact. The optional alternative is available
        // to inspect only while this turn still refers to the very same note.
        void enhanceQuick('Summary', note.body, config, signal, p.trace).then(([summary]) => {
          if (
            summary &&
            summary !== text &&
            !signal.aborted &&
            latest.current.note === note &&
            latest.current.config === config
          )
            show((r) => (r?.heard === heard && r.answer === text ? { ...r, summary } : r))
        })
      }
      return immediate
    }
    if (action !== 'unknown') {
      run(action, value)
      return
    }
    const offer = (target: string, learned = false, matched?: string, byD1 = false) => {
      const cmd = parseCommand(target),
        tool = toolFor(target)
      if (tool && !voiceTools)
        return respond({
          answer: 'This action needs note tools. Check your voice profile and text model.',
          modelError: true,
        })
      const description = tool
        ? 'Use “' + nameOf(note) + '” to ' + target + '?' + (config.geek ? ' (' + tool + ')' : '')
        : 'Did you mean “' + target + '”?'
      const phrase =
        remember(p.vocab, matched || heard, target) !== p.vocab ? matched || heard : undefined
      return respond({
        answer: description,
        pending: {
          cmd,
          stamp: note,
          description,
          phrase,
          target,
          learned,
          byD1,
          tool,
          request: learned ? target : heard,
        },
      })
    }
    const guess = suggest(p.vocab, heard)
    if (guess) return offer(guess.target, guess.learned, guess.matched)
    // Keep personal narrative out of command routing and tool dispatch.
    if (
      /^(?:i\b|today\b|yesterday\b|later\b|tomorrow\b|this (morning|evening|afternoon)\b|my (idea|day|goal|plan)\b|we\b|dear diary|just had|feeling\b|random thought\b)/i.test(
        heard,
      )
    )
      return thought()
    if (
      /^(?:delete|destroy|erase|remove|send|share|upload|publish|uninstall|allow|grant|execute|run)\b/i.test(
        heard,
      )
    )
      return respond({
        blocked: true,
        answer: 'I can’t do that by voice. Nothing changed.',
        help: true,
      })
    const decision = decisionRoute(config)
    const looking = isRecall(heard)
    if (looking) {
      setPhase('searching')
      await new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      )
      if (signal.aborted) return
      const matches = recall(notes, heard, p.recent).slice(0, 3)
      const amount = ['no', 'one', 'two', 'three'][matches.length]
      const kind = /\b(posts?|drafts?|blogs?)\b/i.test(heard) ? 'draft' : 'note'
      if (matches.length || !decision || !eligible(heard))
        return respond({
          matches,
          answer:
            matches.length === 1
              ? 'I found one ' + kind + '. Open it?'
              : matches.length
                ? 'I found ' + amount + ' ' + kind + 's. Which one should we work on?'
                : 'I couldn’t find that. Try a title, a tag or a few words from a note.',
        })
    }
    if (decision && eligible(heard)) {
      const trace = createTrace(config, 'Decision', decision, 'command', p.trace)
      setPhase('choosing')
      show({ heard, answer: 'Choosing an action on this device…' })
      try {
        const target = await decide(
          decision,
          heard,
          {
            home: p.home,
            dialog: p.dialog,
            back: p.recent.length > 1,
            forward: p.canForward,
            tools: voiceTools,
          },
          p.vocab,
          signal,
        )
        signal.throwIfAborted()
        trace.report('Done')
        if (target) return offer(target, false, undefined, true)
      } catch (e) {
        trace.report(
          signal.aborted ? 'Stopped' : e instanceof BudgetExceeded ? 'Timed out' : 'Failed',
        )
        if (signal.aborted) return
        if (e instanceof BudgetExceeded) {
          keyboard()
          setInput(heard)
          show({
            heard: '',
            answer: 'No suggestion in time. Edit your command or try again.',
            blocked: true,
          })
          return
        }
        return respond({
          answer:
            'Decision model unavailable. ' +
            (e as Error).message +
            ' Use an exact command or start a question with “Ask”.',
          modelError: true,
        })
      }
    }
    if (looking)
      return respond({
        blocked: true,
        answer: 'I couldn’t find that. Try a title, a tag or a few words from a note.',
      })
    if (
      !/^(?:ask|explain|tell me|how|why|what|who|when|write|rewrite|draft|revise|polish|tighten|shorten|proofread|brainstorm|suggest|make|compare|can you|help|summari[sz]e|list|give me)\b/i.test(
        heard,
      )
    ) {
      return thought()
    }
    return ask(heard, signal)
  }
  async function ask(heard: string, signal: AbortSignal, onlyTool?: ToolName) {
    const route = routeFor(config, 'Text')
    const writing =
      onlyTool === 'propose_change' ||
      /^(write|rewrite|draft|revise|polish|tighten|shorten|proofread)\b/i.test(heard)
    const budget = writing ? 'draft' : 'reply'
    const trace = createTrace(config, 'Text', route, budget, p.trace)
    setPhase(writing ? 'writing' : onlyTool ? 'tool' : 'thinking')
    show({
      heard,
      answer: (onlyTool ? 'Using ' + onlyTool + ' on “' : 'Thinking about “') + nameOf(note) + '”…',
    })
    const prev = lastAsk.current.note === note ? lastAsk.current.turn : ''
    try {
      const result = await runAgent({
        budget,
        verifyRoute: !!config.routes.Text,
        prompt:
          onlyTool === 'list_tasks'
            ? 'Use list_tasks. List only matching task titles, one per line. ' + heard
            : onlyTool === 'list_links'
              ? 'Use list_links to list the note links.'
              : onlyTool
                ? 'Use ' +
                  onlyTool +
                  ' for this request. Ask for more detail if the request lacks required information. ' +
                  heard
                : heard,
        onlyTool,
        context: nameOf(note) + '\n' + note.body,
        previousExchange: prev,
        config: { ...route, tools: voiceTools },
        signal,
        onStep: (step) => {
          trace.onStep(step)
          if (!signal.aborted && step.tools.length) setPhase('tool')
        },
      })
      signal.throwIfAborted()
      trace.report('Done')
      lastAsk.current = {
        note,
        turn: heard.slice(0, 512) + '\n' + result.answer.slice(0, 1500),
      }
      await answer(
        {
          heard,
          answer: result.answer,
          proposals: result.proposals,
        },
        signal,
      )
    } catch (e) {
      trace.report(
        signal.aborted ? 'Stopped' : e instanceof BudgetExceeded ? 'Timed out' : 'Failed',
      )
      if (!signal.aborted) {
        show({ heard, answer: (e as Error).message, modelError: true })
        keyboard()
      }
    }
  }
  async function listen(previous?: Recording, count = 0, command: boolean | 'replace' = false) {
    const hint = modelHint(routeFor(config, 'Audio').port)
    if (hint) {
      keyboard()
      show((old) => ({
        capture: old?.capture,
        heard: '',
        blocked: true,
        modelError: true,
        answer: hint,
      }))
      return
    }
    const book = atHome && (memo || !!reply?.capture)
    const dictate = !command && (book || memo)
    let busy = false
    const preview = new AbortController()
    async function partial(file: File) {
      if (busy || preview.signal.aborted || signal.aborted) return
      busy = true
      const attempt = AbortSignal.any([signal, preview.signal])
      const trace = createTrace(config, 'Audio', routeFor(config, 'Audio'), 'partial', p.trace)
      const paint = stream(attempt)
      try {
        const text = await transcribe(file, config, attempt, trace.onStep, paint, true)
        attempt.throwIfAborted()
        if (text.trim()) paint(text)
        trace.report('Done')
      } catch (e) {
        trace.report(
          attempt.aborted || (e as Error).name === 'AbortError'
            ? 'Stopped'
            : e instanceof BudgetExceeded
              ? 'Timed out'
              : 'Failed',
        )
      } finally {
        busy = false
      }
    }
    const signal = begin()
    setCommandMic(!!command)
    setFollow(!!previous)
    setPhase('requesting')
    let voiced = 0,
      last = 0
    try {
      const r = await startRecording(
        (amplitude) => {
          if (signal.aborted) return
          meter(amplitude)
          if (amplitude > 0.065) {
            last = performance.now()
            voiced++
          }
          if (!dictate && !profile.manualStop && voiced >= 4 && performance.now() - last > 1750)
            record.current?.stop()
        },
        signal,
        previous,
        book && dictate
          ? partial
          : atHome && !previous && !reply && !command
            ? (file) => {
                if (file.size >= 44 + 5 * 2 * previewRate) void partial(file)
              }
            : undefined,
      )
      record.current = r
      setPhase('listening')
      const file = await r.finished.finally(() => preview.abort())
      if (signal.aborted) return
      record.current = undefined
      if (previous && !voiced) {
        reset()
        return
      }
      await decode(file, signal, r, count, dictate, command)
    } catch (e) {
      if (signal.aborted) return
      keyboard()
      show({
        capture: reply?.capture,
        heard: '',
        blocked: true,
        answer:
          'Microphone unavailable. ' +
          (e as Error).message.replace(/^Microphone unavailable. /, ''),
      })
    }
  }
  async function decode(
    file: File,
    signal: AbortSignal,
    r?: Recording,
    count = 0,
    dictation = true,
    command: boolean | 'replace' = false,
  ) {
    meter(0)
    setPhase('transcribing')
    const trace = createTrace(config, 'Audio', routeFor(config, 'Audio'), 'transcription', p.trace)
    try {
      const text = (
        await transcribe(
          file,
          config,
          signal,
          trace.onStep,
          atHome && !command ? stream(signal) : undefined,
        )
      ).trim()
      signal.throwIfAborted()
      if (!text) throw Error('No speech detected. Try again or type instead.')
      trace.report('Done')
      if (command) {
        reset()
        if (command === 'replace') notebook.current?.replacement(text)
        else notebook.current?.command(text)
      } else if (atHome && dictation) {
        reset()
        // Dictation is always literal. Append to the most recent edit, even if
        // the user kept typing while the audio model was running.
        show((old) => ({
          heard: '',
          answer: '',
          capture: {
            ...old?.capture,
            text: [old?.capture?.text, text].filter(Boolean).join('\n\n'),
            recorded: true,
          },
        }))
      } else await submit(text, r, count, dictation)
    } catch (e) {
      trace.report(
        signal.aborted ? 'Stopped' : e instanceof BudgetExceeded ? 'Timed out' : 'Failed',
      )
      if (!signal.aborted) {
        keyboard()
        show((old) => ({
          capture: old?.capture,
          heard: '',
          answer: 'Transcription unavailable. ' + (e as Error).message,
          modelError: true,
        }))
      }
    }
  }

  const active = phase !== 'idle'
  const mic = phase === 'listening'
  const visual: SparkState =
    phase === 'requesting'
      ? 'idle'
      : active
        ? (phase as SparkState)
        : reply?.matches?.length
          ? 'matches'
          : reply?.pending || reply?.capture
            ? 'review'
            : memo
              ? 'writing'
              : 'idle'
  const blocked =
    (!active || phase === 'speaking') &&
    Boolean(reply?.blocked || reply?.modelError || reply?.matches?.length === 0)
  const status =
    phase === 'choosing'
      ? 'Choosing…'
      : phase === 'tool'
        ? 'Using tool…'
        : phase === 'writing'
          ? 'Writing…'
          : phase === 'searching'
            ? 'Searching…'
            : mic
              ? follow
                ? 'Listening for a reply…'
                : memo
                  ? 'Recording a note…'
                  : 'Listening…'
              : phase === 'thinking'
                ? 'Thinking…'
                : phase === 'transcribing'
                  ? 'Transcribing…'
                  : phase === 'speaking'
                    ? 'Speaking…'
                    : 'Opening mic…'
  // Typing a new command immediately supersedes an optional decision.
  const canType = !active || phase === 'choosing'
  const mixed = !!reply || memo
  const small = !atHome
  const compact = small || typing || active
  const recent: Note[] = []
  if (p.home) {
    const seen = new Set<string>()
    function add(n?: Note) {
      if (n && !seen.has(n.id) && recent.length < 3) {
        seen.add(n.id)
        recent.push(n)
      }
    }
    add(note)
    for (const id of p.recent) {
      if (recent.length === 3) break
      if (!seen.has(id)) add(notes.find((n) => n.id === id))
    }
    if (!p.vault && recent.length < 3) add(notes.find((n) => n.id === 'liquid-explained'))
    for (const n of notes) {
      if (recent.length === 3) break
      add(n)
    }
  }
  const results = reply && (
    <section className="voice-result" aria-live="polite">
      <button className="close-result" onClick={dismiss} aria-label="Dismiss answer">
        <X size={17} />
      </button>
      {reply.heard && !reply.capture && <div className="heard">“{reply.heard}”</div>}
      <div className="answer">{reply.answer}</div>
      {reply.summary && (
        <details className="voice-summary">
          <summary>Review local AI summary</summary>
          <p>{reply.summary}</p>
        </details>
      )}
      {reply.capture && (
        <div className="thought">
          <textarea
            aria-label="Captured thought"
            rows={reply.capture.draft ? 8 : 4}
            disabled={active}
            value={reply.capture.text}
            onChange={(e) =>
              show({ ...reply, capture: { ...reply.capture!, text: e.target.value } })
            }
          />
          <small>
            {reply.capture.draft
              ? 'Your draft stays private until you export it.'
              : profile.style + ' · Only this text goes to your local model if you draft a post.'}
          </small>
          <div className="v-approvals">
            {reply.capture.draft ? (
              <>
                <button
                  className="voice-primary"
                  disabled={active || !reply.capture.text.trim()}
                  onClick={() => keep('blog')}
                >
                  Save draft
                </button>
                <button
                  className="v-soft"
                  disabled={active}
                  onClick={() => void submit('restore original')}
                >
                  Restore original
                </button>
              </>
            ) : (
              <>
                <button
                  className={mode === 'Brain dump' ? 'voice-primary' : 'v-soft'}
                  disabled={active || !reply.capture.text.trim()}
                  onClick={() => keep('note')}
                >
                  Save note
                </button>
                <button
                  className={mode === 'Journal' ? 'voice-primary' : 'v-soft'}
                  disabled={active || !reply.capture.text.trim()}
                  onClick={() => keep('journal')}
                >
                  Add to journal
                </button>
                <button
                  className={mode === 'Blog post' ? 'voice-primary' : 'v-soft'}
                  disabled={active || !reply.capture.text.trim()}
                  onClick={() => void shape()}
                >
                  Draft blog post
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {reply.matches?.map(({ note: n, reason }, i) => {
        const Icon = icons[n.icon] || BookOpen
        return (
          <button key={n.id} className="voice-match" onClick={() => open(n)}>
            <span className="ordinal">{i + 1}</span>
            <Icon size={19} />
            <div>
              <b>{nameOf(n)}</b>
              <small>
                {[...new Set([n.folder, ...reason.split(' · ')])].filter(Boolean).join(' · ')}
              </small>
            </div>
            <ChevronRight size={16} />
          </button>
        )
      })}
      {reply.proposals?.map((text, i) => (
        <button
          key={i}
          className="voice-match"
          onClick={() => {
            const pending = review({ action: 'append', value: text }, p)!
            reset()
            show({ heard: '', answer: pending.description, pending })
          }}
        >
          Review addition <ChevronRight size={16} />
          {text.slice(0, 114)}
        </button>
      ))}
      {reply.help && (
        <div className="v-help">
          {actions.map((a) => (
            <button key={a} onClick={() => void submit(a)}>
              {a}
            </button>
          ))}
        </div>
      )}
      {reply.modelError && (
        <button className="v-soft" onClick={() => run('settings', 'Models')}>
          Local model settings <ArrowRight size={14} />
        </button>
      )}
      {reply.pending && (
        <>
          {reply.pending.target && (
            <small>
              {reply.pending.learned
                ? 'From your command memory.'
                : reply.pending.byD1
                  ? 'Suggested by your local decision model.'
                  : 'Suggested from common commands.'}{' '}
              {reply.pending.phrase &&
                !reply.pending.learned &&
                'Remember saves this phrase locally.'}
            </small>
          )}
          <div className="v-approvals">
            <button className="voice-primary" onClick={() => confirm()}>
              <Check size={16} />
              Confirm
            </button>
            {reply.pending.phrase && !reply.pending.learned && (
              <button className="v-soft" onClick={() => confirm(true)}>
                Confirm and remember
              </button>
            )}
            <button className="v-soft" onClick={dismiss}>
              Cancel
            </button>
            {reply.pending.phrase && (
              <button className="v-soft" onClick={() => run('settings', 'Commands')}>
                Edit shortcuts
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
  const controls = (
    <div className={'voice-controls' + (typing ? ' typing' : '')}>
      {small && (
        <button
          className="mini-orb"
          title="Voice home"
          aria-label="Voice home"
          onClick={() => run('home')}
        >
          <Orb
            charm={profile.charm}
            eyes={profile.eyes}
            level={profile.still ? 0 : level}
            active={active}
            state={visual}
            blocked={blocked}
            small
          />
        </button>
      )}
      {typing && canType && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit(input, undefined, 0, memo)
          }}
        >
          <input
            ref={field}
            value={input}
            aria-label="Command"
            maxLength={8192}
            placeholder={
              memo
                ? 'Write a note…'
                : reply?.pending
                  ? 'Confirm or cancel…'
                  : reply?.matches?.length
                    ? 'Which one?'
                    : 'Write a thought or command…'
            }
            onChange={(e) => {
              if (phase === 'choosing') dismiss()
              setInput(e.target.value)
            }}
          />
          <button type="submit" aria-label="Send command" disabled={!input.trim()}>
            <ArrowUp size={19} />
          </button>
        </form>
      )}
      <button
        className={
          'voice-primary start' + (mic ? ' live' : '') + (compact && !active ? ' short' : '')
        }
        aria-label={mic ? 'Stop recording' : active ? 'Stop ' + phase : 'Drop a thought'}
        title={active ? status : 'Drop a thought (⌘ ⇧ Space)'}
        onClick={() => (mic ? record.current?.stop() : active ? reset() : void listen())}
      >
        {active ? (
          <>
            {mic || phase === 'speaking' ? (
              <Square fill="currentColor" size={14} />
            ) : (
              <LoaderCircle size={18} className="v-spin" />
            )}
            {status}
          </>
        ) : (
          <>
            <Mic size={21} />
            {(!compact || (small && !typing)) && (
              <span>{memo ? 'Record a note' : small ? 'Capture' : 'Drop a thought'}</span>
            )}
          </>
        )}
      </button>
      {!typing && canType && (
        <button
          className="v-round"
          type="button"
          title="Type a command"
          aria-label="Type a command"
          onClick={keyboard}
        >
          <Keyboard size={21} />
        </button>
      )}
      {(typing || active) && (
        <button
          className="v-round"
          aria-label={active ? 'Cancel recording or reply' : 'Hide keyboard'}
          onClick={() => {
            reset()
            setTyping(false)
          }}
        >
          <X size={18} />
        </button>
      )}
      {small && !active && !typing && (
        <button className="dock-help" onClick={help} aria-label="Voice commands">
          <CircleHelp size={18} />
        </button>
      )}
    </div>
  )
  const dock = (
    <div
      className={
        'voice-dock' +
        (profile.silver ? ' silver' : '') +
        (profile.still ? ' still' : '') +
        (typing ? ' typing' : '') +
        (reply ? ' expanded' : '')
      }
    >
      {results}
      {controls}
    </div>
  )
  const mount = p.dialog ? p.mount : p.dock
  if (!p.home) return mount ? createPortal(dock, mount) : null
  if (atHome && (memo || reply?.capture)) {
    return (
      <Notebook
        ref={notebook}
        profile={profile}
        config={config}
        notes={notes}
        trace={p.trace}
        initialKind={
          !memo
            ? undefined
            : mode === 'Blog post'
              ? 'blog'
              : mode === 'Journal'
                ? 'journal'
                : 'note'
        }
        thought={reply?.capture}
        edit={(text) =>
          show((old) => ({
            heard: '',
            answer: '',
            capture: { ...old?.capture, text, recorded: false },
          }))
        }
        phase={phase}
        live={live}
        level={level}
        commandMic={commandMic}
        visual={visual}
        error={blocked ? reply?.answer : undefined}
        record={(command) => void listen(undefined, 0, command)}
        stop={() => (mic ? record.current?.stop() : reset())}
        dismiss={dismiss}
        draft={(style, kind, edit) => void shape(style, kind, edit)}
        undo={() =>
          show((old) =>
            old?.capture?.prior
              ? {
                  heard: '',
                  answer: '',
                  capture: { ...old.capture, ...old.capture.prior, prior: undefined },
                }
              : old,
          )
        }
        restore={() =>
          show({ heard: '', answer: '', capture: { text: reply?.capture?.original || '' } })
        }
        save={(text, kind, page) => {
          dismiss()
          latest.current.saveCapture(text, kind, page)
        }}
      />
    )
  }
  return (
    <div
      className={
        'voice-world voice-home' +
        (profile.silver ? ' silver' : '') +
        (profile.still ? ' still' : '') +
        (mixed ? ' answering' : '')
      }
    >
      <Sky />
      <div className="voice-header">
        <Wordmark />
        <div className="voice-tabs">
          <button aria-pressed="true" onClick={dismiss}>
            <AudioLines size={17} />
            Voice
          </button>
          <button aria-label="Open editor" onClick={() => open(note)}>
            <BookOpen size={16} />
            Notes
          </button>
          <button onClick={() => run('graph')}>
            <Network size={16} />
            Graph
          </button>
        </div>
        <div className="v-settings">
          <DesktopStatus open={() => run('settings', 'Models')} />
          {p.reminder && (
            <button title="Review reminders" onClick={() => run('tasks')}>
              <Bell size={18} />
            </button>
          )}
          <button aria-label="Workspace settings" onClick={() => run('settings')}>
            <ShieldCheck size={16} /> <span>{p.vault ? 'Local vault' : 'On device'}</span>
          </button>
          <button aria-label="Voice profile" title="Voice profile" onClick={p.settings}>
            <SlidersHorizontal size={18} />
          </button>
        </div>
      </div>
      <div className="voice-core">
        <Orb
          charm={profile.charm}
          eyes={profile.eyes}
          level={profile.still ? 0 : level}
          active={active}
          state={visual}
          blocked={blocked}
        />
        {!reply && (
          <h1>
            {mic ? (
              <>
                I’m <em>listening.</em>
              </>
            ) : (
              <>
                What’s on your <em>mind?</em>
              </>
            )}
          </h1>
        )}
        {atHome && (phase === 'listening' || phase === 'transcribing') && live && (
          <div className="voice-transcript">{live}</div>
        )}
        {atHome && results}
        {atHome && controls}
        {atHome && typing && !active && !reply && (
          <small className="voice-scope">Questions use “{nameOf(note)}” as context.</small>
        )}
        {!active && !reply?.capture && (
          <div className="v-options">
            <button onClick={() => prepare('Brain dump')}>
              <AudioLines size={16} />
              Brain dump
            </button>
            <button onClick={() => prepare('Journal')}>
              <BookOpen size={15} />
              Journal
            </button>
            <button onClick={() => prepare('Blog post')}>
              <PencilLine size={15} />
              Blog post
            </button>
            <button onClick={() => upload.current?.click()}>
              <FileAudio size={15} />
              Transcribe
            </button>
            <button onClick={help} aria-label="Voice commands" title="Voice commands">
              <CircleHelp size={17} />
            </button>
          </div>
        )}
        <input
          ref={upload}
          type="file"
          hidden
          accept="audio/*"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void decode(file, begin())
          }}
        />
        {active && (
          <p className="voice-deck" role="status">
            {mic
              ? 'Stop recording to finish on this device.'
              : phase === 'speaking'
                ? 'Playing through a local system voice.'
                : 'Working on this device.'}
          </p>
        )}
        {!mixed && !active && (
          <button
            className="voice-example"
            onClick={() => void submit(p.vault ? 'Show my tasks' : actions[0])}
          >
            <Sparkles size={15} />“{p.vault ? 'Show my tasks' : actions[0]}”{' '}
            <ArrowUpRight size={15} />
          </button>
        )}
      </div>
      {(!mixed || p.error || p.dirty > 0) && (
        <div className="jump">
          <div>
            <b>{p.error || 'Jump back in'}</b>
            {p.dirty > 0 && (
              <button onClick={() => void submit('save')}>{p.dirty} unsaved · Review</button>
            )}
            <button onClick={() => run('tasks')}>
              <ListChecks size={16} /> Tasks
            </button>
          </div>
          <div className="jump-list">
            {recent.map((n) => {
              const Icon = icons[n.icon] || PencilLine
              return (
                <button key={n.id} onClick={() => open(n)}>
                  <Icon size={19} />
                  <span>{nameOf(n)}</span>
                  <ArrowUpRight size={15} />
                </button>
              )
            })}
          </div>
        </div>
      )}
      {p.dialog && p.mount && createPortal(dock, p.mount)}
    </div>
  )
}
