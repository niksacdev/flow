import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  CheckCheck,
  ChevronRight,
  FileText,
  ListChecks,
  Maximize2,
  PanelRightClose,
  Paperclip,
  Settings2,
  Sparkles,
  Tags,
  X,
  Plus,
  ShieldCheck,
  LoaderCircle,
  Copy,
  ScanText,
  Pilcrow,
} from 'lucide-react'
import type { Note } from './types'
import { type Connection, summarize, suggestions, tasks, tags } from './context'
import { runAgent } from './agent'
import {
  routeFor,
  mediaType,
  createTrace,
  quickAIEnabled,
  type Preferences,
  type Run,
} from './local'
import { budgetForMedia, BudgetExceeded } from './latency'
import { createQuickCache, enhanceQuick, type QuickMode } from './quick'
import './quick.css'
import { RunIndicator } from './LocalSettings'
import { obsidianTools, type ObsidianConfig } from './obsidian'
import { Glyph, tagLine } from './demo'
type GraphProps = {
  note: Note
  connections: Connection[]
  go: (n: Note) => void
  big?: boolean
  openTag: (s: string) => void
}
export function Graph({ note, connections, go, big, openTag }: GraphProps) {
  const positions = [
    [60, 45],
    [201, 42],
    [188, 135],
    [52, 125],
    [118, 18],
    [244, 95],
    [111, 146],
    [16, 80],
  ]
  const dots = [
    '#5a96c0',
    '#d89853',
    '#9376bf',
    '#60aa84',
    '#bc7796',
    '#d48068',
    '#608eb9',
    '#639d8b',
  ]
  const shown = connections.slice(0, 8)
  const labels = tags(note.body).slice(0, 4)
  const locations = [
    [92, 94],
    [155, 48],
    [159, 105],
    [86, 61],
  ]
  return (
    <div className={'network' + (big ? ' big' : '')}>
      <svg viewBox="0 0 264 164" aria-label="Connections to this note">
        {shown.map((edge, i) => (
          <line
            key={i}
            x1="128"
            y1="81"
            x2={positions[i][0]}
            y2={positions[i][1]}
            stroke="#a2bcb1"
            strokeDasharray={edge.score < 8 ? '4 3' : undefined}
          />
        ))}
        {labels.map((tag, i) => (
          <g key={tag}>
            <line x1="128" y1="81" x2={locations[i][0]} y2={locations[i][1]} stroke="#bad0c6" />
            {shown.map(
              ({ note: n }, j) =>
                tags(n.body).includes(tag) && (
                  <line
                    key={j}
                    x1={locations[i][0]}
                    y1={locations[i][1]}
                    x2={positions[j][0]}
                    y2={positions[j][1]}
                    stroke="#bccdc6"
                    strokeWidth=".85"
                  />
                ),
            )}
          </g>
        ))}
        {labels.map((tag, i) => (
          <g
            key={tag}
            onClick={() => openTag(tag)}
            role="button"
            aria-label={'#' + tag}
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && openTag(tag)}
          >
            <title>#{tag}</title>
            <circle
              cx={locations[i][0]}
              cy={locations[i][1]}
              r="4.5"
              fill="#9cb4ac"
              stroke="white"
            />
          </g>
        ))}
        {shown.map(({ note: n, reasons }, i) => (
          <g
            key={n.id}
            onClick={() => go(n)}
            tabIndex={0}
            role="button"
            onKeyDown={(e) => e.key === 'Enter' && go(n)}
            aria-label={n.title}
          >
            <title>{n.title + ' · ' + reasons.join(' · ')}</title>
            <circle cx={positions[i][0]} cy={positions[i][1]} r="9" fill={dots[i]} opacity=".16" />
            <circle cx={positions[i][0]} cy={positions[i][1]} r="6" fill={dots[i]} />
            {big && (
              <text
                x={Math.min(228, Math.max(38, positions[i][0]))}
                y={positions[i][1] + 14}
                textAnchor="middle"
              >
                {n.title.slice(0, 22)}
              </text>
            )}
          </g>
        ))}
        <circle cx="128" cy="81" r="19" fill="#d9efe5" />
        <circle cx="128" cy="81" r="13" fill="#207c61" />
        <FileText x={121} y={74} width={14} height={14} color="white" />
      </svg>
    </div>
  )
}
type Props = GraphProps & {
  defaultTools: boolean
  close: () => void
  settings: () => void
  graph: () => void
  config: Preferences
  recent?: Run
  diagnostics: () => void
  trace: (run: Run) => void
  obsidian: ObsidianConfig
  selection: string
  clear: () => void
  append: (s: string) => void
  addTag: (tag: string) => void
  showTasks: () => void
}
export default function Assistant(p: Props) {
  const { note, selection, connections } = p
  const presets = {
    'Writing coach':
      'Tighten the phrasing in my voice. Keep the details and uncertainty intact. Return only the revised passage.',
    'Research aide':
      'Compare these notes. List connections and contradictions, naming the source for each.',
    'Task planner':
      'Extract commitments as a Markdown checklist. Use only dates the notes specify.',
    'Media notes': 'Summarize this attachment. Separate observations from anything uncertain.',
    'Blog editor':
      'Open with the strongest concrete detail in my notes. Follow with a short outline. Omit private details.',
  }
  const [withTools, allowTools] = useState(p.defaultTools)
  const [presetsOpen, setPresetsOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [proposals, propose] = useState<string[]>([])
  const [calls, call] = useState<string[]>([])
  const [answer, setAnswer] = useState('')
  const [kind, setKind] = useState('')
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState<File>()
  const feature = mediaType(file)
  const selectedModel = routeFor(p.config, feature)
  const model = {
    ...selectedModel,
    tools: selectedModel.tools && withTools && p.config.maxSteps > 1,
  }
  const [extra, setExtra] = useState<string[]>([])
  const [scope, setScope] = useState(false)
  const [status, setStatus] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const prompt = useRef<HTMLTextAreaElement>(null)
  const controller = useRef<AbortController | null>(null)
  const preview = useRef<HTMLParagraphElement>(null)
  const quickJob = useRef<AbortController | null>(null)
  const [improved, improve] = useState<'checking' | { items: string[]; cached: boolean }>()
  // Immutable note and config include the text route, model settings and consent.
  // Replacing the scope also drops suggestions when an edit is undone.
  const cache = useMemo(createQuickCache, [
    note,
    selection,
    p.config,
    p.obsidian,
    p.defaultTools,
    withTools,
    extra,
  ])
  function clearQuick() {
    quickJob.current?.abort()
    quickJob.current = null
    improve(undefined)
  }
  useLayoutEffect(() => {
    clearQuick()
    if (controller.current) {
      controller.current.abort()
      setKind('')
    }
    return () => {
      controller.current?.abort()
      quickJob.current?.abort()
      cache.clear()
    }
  }, [cache])
  useEffect(() => {
    if (selection) {
      setExtra([])
      prompt.current?.focus()
    }
  }, [selection])
  const selected = connections.filter((c) => extra.includes(c.note.id))
  const existingTags = useMemo(() => (kind === 'Tags' ? tags(note.body) : []), [kind, note.body])
  function quick(mode: QuickMode) {
    clearQuick()
    propose([])
    call([])
    scroller.current?.scrollTo(0, 0)
    const source = selection || tagLine(note.body).content
    const known = mode === 'Tags' ? tags(note.body) : []
    let result = ''
    if (mode === 'Summary') result = summarize(source) || 'Write a few sentences to summarize.'
    if (mode === 'Tasks') {
      const n = { ...note, body: source }
      result =
        [...tasks(n).filter((t) => !t.done), ...suggestions(n)]
          .map((t) => '- [ ] ' + t.text)
          .join('\n') || 'No open tasks found. Try writing “I need to…” in a note.'
    }
    if (mode === 'Tags') {
      const words = source.toLowerCase().match(/[\p{L}]{5,}/gu) || []
      const proposed = [
        ...connections.flatMap((c) => tags(c.note.body)),
        ...words.filter(
          (w) =>
            ![
              'before',
              'there',
              'would',
              'which',
              'place',
              'about',
              'these',
              'their',
              'after',
              'could',
              'should',
            ].includes(w),
        ),
      ]
      result = [...new Set(proposed)]
        .filter((w) => !known.includes(w))
        .slice(0, 4)
        .join(' ')
    }
    setAnswer(result)
    setKind(mode)
    setStatus('')
    if (!quickAIEnabled(p.config)) return
    const previous = mode === 'Tags' ? [...known, ...result.split(' ')] : [result]
    const alternatives = (items: string[]) => items.filter((item) => !previous.includes(item))
    const cached = cache.get(mode)
    if (cached) {
      improve({ items: alternatives(cached), cached: true })
      return
    }
    const job = new AbortController()
    quickJob.current = job
    improve('checking')
    // Return control to the editor before starting optional model work.
    window.setTimeout(async () => {
      if (job.signal.aborted) return
      const next = await enhanceQuick(mode, source, p.config, job.signal, p.trace)
      if (job.signal.aborted || quickJob.current !== job) return
      cache.remember(mode, next, job.signal)
      improve({ items: alternatives(next), cached: false })
    }, 0)
  }
  async function run() {
    if (!question.trim() || busy) return
    clearQuick()
    scroller.current?.scrollTo(0, 0)
    const abort = new AbortController()
    controller.current = abort
    setBusy(true)
    setKind('Assistant')
    setScope(false)
    setPresetsOpen(false)
    propose([])
    call([])
    const budget = budgetForMedia(file)
    const trace = createTrace(p.config, feature, model, budget, p.trace)
    setStatus('')
    setAnswer('')
    const context = [
      selection || note.title + '\n' + note.body,
      ...selected.map((c) => c.note.title + '\n' + c.note.body),
    ].join('\n\n---\n\n')
    // Keep partial text separate from the actionable answer. A burst of tokens
    // updates only this text node, at most once per paint.
    let frame: number | undefined
    let pending = ''
    function showPreview(text: string) {
      if (abort.signal.aborted || controller.current !== abort) return
      pending = text
      if (frame !== undefined) return
      frame = requestAnimationFrame(() => {
        frame = undefined
        if (abort.signal.aborted || controller.current !== abort || !preview.current) return
        preview.current.textContent = pending
        preview.current.hidden = false
      })
    }
    try {
      const result = await runAgent({
        prompt: question,
        media: file,
        budget,
        verifyRoute: !!p.config.routes[feature],
        signal: abort.signal,
        config: model,
        externalTools: model.tools ? obsidianTools(p.obsidian) : [],
        onText: model.tools ? undefined : showPreview,
        onStep: (step) => {
          if (abort.signal.aborted) return
          trace.onStep(step)
          if (step.tools.length) call((names) => [...names, ...step.tools.map((t) => t.name)])
        },
        context,
      })
      abort.signal.throwIfAborted()
      setAnswer(result.answer)
      propose(result.proposals)
      trace.report('Done')
      setQuestion('')
      setFile(undefined)
    } catch (error) {
      trace.report(
        abort.signal.aborted ? 'Stopped' : error instanceof BudgetExceeded ? 'Timed out' : 'Failed',
      )
      if (!abort.signal.aborted) {
        setKind('Local model')
        setAnswer((error as Error).message)
      }
    } finally {
      if (frame !== undefined) cancelAnimationFrame(frame)
      controller.current = null
      setBusy(false)
    }
  }
  const items = [
    ['Summarize note', 'Summary', ScanText],
    ['Find action items', 'Tasks', ListChecks],
    ['Suggest tags', 'Tags', Tags],
  ] as const
  return (
    <aside className="assistant">
      <header>
        <Sparkles size={19} color="var(--green)" />
        <strong>Assistant</strong>
        <div className="flex" />
        <button title="Local AI settings" onClick={p.settings}>
          <Settings2 size={17} />
        </button>
        <button title="Close assistant" onClick={p.close}>
          <PanelRightClose size={17} />
        </button>
      </header>
      <div ref={scroller} className="assist-scroll">
        {kind ? (
          <section className="output">
            <div className="line">
              <b>{kind}</b>
              <div className="flex" />
              <button
                title={busy ? 'Stop request' : 'Dismiss'}
                onClick={() => {
                  controller.current?.abort()
                  clearQuick()
                  setKind('')
                }}
              >
                <X size={16} />
              </button>
            </div>
            {busy ? (
              <>
                <p className="line" role="status">
                  <LoaderCircle className="spin" size={16} />
                  Working locally…
                </p>
                {!model.tools && <p data-streaming ref={preview} aria-busy="true" hidden />}
              </>
            ) : kind === 'Tags' ? (
              <div className="chips">
                {answer
                  ? answer.split(' ').map((t) => (
                      <button
                        key={t}
                        className="chip shade0"
                        disabled={existingTags.includes(t)}
                        onClick={() => p.addTag(t)}
                      >
                        {existingTags.includes(t) ? <CheckCheck size={13} /> : <Plus size={13} />}
                        {t}
                      </button>
                    ))
                  : 'Add more detail for suggestions.'}
              </div>
            ) : (
              <p>{answer}</p>
            )}
            {!busy && (
              <div className="line">
                {kind === 'Local model' ? (
                  <button className="link" onClick={p.settings}>
                    Model setup
                  </button>
                ) : kind === 'Tasks' ? (
                  <button className="link" onClick={p.showTasks}>
                    Review tasks
                  </button>
                ) : (
                  kind !== 'Tags' &&
                  answer && (
                    <>
                      <button
                        className="link"
                        onClick={() => {
                          clearQuick()
                          p.append(answer)
                          setKind('')
                        }}
                      >
                        <Plus size={15} />
                        Append to note
                      </button>
                      <button
                        aria-label="Copy"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(answer)
                            setStatus('Copied')
                          } catch {
                            setStatus('Select text to copy')
                          }
                        }}
                      >
                        <Copy size={15} />
                        {status}
                      </button>
                    </>
                  )
                )}
              </div>
            )}
            {calls.length > 0 && (
              <div className="toolreview">
                <span>Tools used</span>
                {calls.map((name, i) => (
                  <code key={i}>{name}</code>
                ))}
              </div>
            )}
            {!busy &&
              proposals.map((value, i) => (
                <div className="review" key={i}>
                  <b>Proposed edit</b>
                  <p>{value}</p>
                  <div className="line">
                    <button
                      className="link"
                      onClick={() => {
                        p.append(value)
                        propose(proposals.filter((_, j) => j !== i))
                      }}
                    >
                      Append edit
                    </button>
                    <button onClick={() => propose(proposals.filter((_, j) => j !== i))}>
                      Skip
                    </button>
                  </div>
                </div>
              ))}
            {kind !== 'Assistant' && kind !== 'Local model' && (
              <small>
                Offline · {kind === 'Tags' ? 'Related notes and keywords' : 'Text analysis'}
              </small>
            )}
            {improved && (
              <div className="quick-ai" aria-live="polite">
                {improved === 'checking' ? (
                  'Local AI · Checking…'
                ) : !improved.items.length ? (
                  'Instant result kept'
                ) : (
                  <details>
                    <summary>Review local AI</summary>
                    {improved.items.map((item) =>
                      kind === 'Tags' ? (
                        <button
                          key={item}
                          className="chip shade0"
                          aria-label={'Add tag ' + item}
                          onClick={() => p.addTag(item)}
                        >
                          <Plus size={13} />
                          {item}
                        </button>
                      ) : (
                        <div key={item}>
                          <p>{item}</p>
                          <button
                            className="link"
                            onClick={() => {
                              p.append(kind === 'Tasks' ? '- [ ] ' + item : item)
                              clearQuick()
                              setKind('')
                            }}
                          >
                            <Plus size={14} />
                            {kind === 'Tasks' ? 'Add as task' : 'Append AI summary'}
                          </button>
                        </div>
                      ),
                    )}
                  </details>
                )}
                {improved !== 'checking' && improved.cached && <small>Reused on this device</small>}
              </div>
            )}
          </section>
        ) : null}
        <div className="sectionhead">Quick actions</div>
        {items.map(([title, mode, Icon]) => (
          <button className="action" key={mode} disabled={busy} onClick={() => quick(mode)}>
            <Icon size={17} />
            {title}
            <div className="flex" />
            <ChevronRight size={14} />
          </button>
        ))}
        <hr />
        <div className="line">
          <div className="sectionhead">Connections</div>
          <div className="flex" />
          <button title="Explore graph" onClick={p.graph}>
            <Maximize2 size={15} />
          </button>
        </div>
        <Graph {...p} />
        {connections.slice(0, 3).map(({ note: n, reasons }) => (
          <button
            key={n.id}
            className="related"
            title={reasons.join(' · ')}
            onClick={() => p.go(n)}
          >
            <Glyph note={n} size={16} />
            <span>{n.title}</span>
            <div className="flex" />
            <ChevronRight size={14} />
          </button>
        ))}
        {connections.length > 3 && (
          <button className="link all" onClick={p.graph}>
            View all {connections.length} connections <ChevronRight size={14} />
          </button>
        )}
        {!connections.length && <small>Use #tags or [[note links]] to connect pages.</small>}
      </div>
      <div className="composer">
        {p.config.geek && <RunIndicator key={p.recent?.id} run={p.recent} open={p.diagnostics} />}
        {scope && (
          <div className="pop scopes">
            <strong>Include in this request</strong>
            <small>{selection ? 'Selected text' : 'Current note'}</small>
            {connections.slice(0, 10).map(({ note: n }) => (
              <label key={n.id}>
                <input
                  type="checkbox"
                  checked={extra.includes(n.id)}
                  onChange={() =>
                    setExtra(
                      extra.includes(n.id) ? extra.filter((i) => i !== n.id) : [...extra, n.id],
                    )
                  }
                />
                {n.title}
              </label>
            ))}
            <hr />
            <label>
              <input
                type="checkbox"
                disabled={!selectedModel.tools || p.config.maxSteps === 1}
                checked={!!model.tools}
                onChange={(e) => allowTools(e.target.checked)}
              />{' '}
              Allow tools
            </label>
            <small>
              {!selectedModel.tools
                ? 'Tools disabled for this model.'
                : p.config.maxSteps === 1
                  ? 'Raise the call limit in Geek mode to allow tools.'
                  : model.tools
                    ? 'Search text, list tasks and links, or suggest edits for review.'
                    : 'Single answer without tool access.'}
            </small>
            {model.tools && p.obsidian.enabled && (
              <small>Obsidian reads require separate approval.</small>
            )}
            <button className="link" onClick={() => setScope(false)}>
              Done
            </button>
          </div>
        )}
        {presetsOpen && (
          <div className="pop scopes">
            <strong>What needs work?</strong>
            <small>Review the prompt before sending.</small>
            {Object.entries(presets).map(([name, promptText]) => (
              <button
                key={name}
                onClick={() => {
                  const guide: Record<string, string> = {
                    'Task planner':
                      'Use list_tasks to check existing items before proposing additions.',
                    'Research aide': 'Use list_links to inspect explicit references.',
                    'Writing coach': 'Use propose_change to preview the revision.',
                    'Blog editor': 'Use propose_change for the draft.',
                  }
                  setQuestion(
                    [promptText, model.tools ? guide[name] : null].filter(Boolean).join(' '),
                  )
                  setPresetsOpen(false)
                  prompt.current?.focus()
                }}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <div className="ask">
          <div className="line">
            <button
              disabled={busy}
              className="scope"
              onClick={() => {
                setPresetsOpen(false)
                setScope(!scope)
              }}
            >
              <Pilcrow size={13} />
              {selection ? 'Selection' : 'This note'}
              {selected.length ? ' + ' + selected.length : ''}
            </button>
            {selection && (
              <button title="Clear selection" disabled={busy} onClick={p.clear}>
                <X size={14} />
              </button>
            )}
          </div>
          {file && (
            <button disabled={busy} className="attached" onClick={() => setFile(undefined)}>
              <X size={14} />
              <span>{file.name}</span>
            </button>
          )}
          <textarea
            disabled={busy}
            value={question}
            ref={prompt}
            aria-label="Ask assistant"
            placeholder={selection ? 'Tighten this passage…' : 'Turn these notes into an outline…'}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                run()
              }
            }}
          />
          <div className="line">
            <input
              type="file"
              ref={input}
              accept="image/*,audio/*,video/*"
              hidden
              onChange={(e) => {
                const next = e.target.files?.[0]
                try {
                  mediaType(next)
                  setFile(next)
                } catch (error) {
                  clearQuick()
                  setFile(undefined)
                  setKind('Local model')
                  setAnswer((error as Error).message)
                  propose([])
                  call([])
                }
                e.target.value = ''
              }}
            />
            <button
              disabled={busy}
              title="Attach audio, video or image"
              onClick={() => input.current?.click()}
            >
              <Paperclip size={17} />
            </button>
            <button
              className="presets"
              disabled={busy}
              title="Assistant prompts"
              onClick={() => {
                setPresetsOpen(!presetsOpen)
                setScope(false)
              }}
            >
              <Sparkles size={14} />
              Agents
            </button>
            <div className="flex" />
            <button
              className="send"
              aria-label="Send to local model"
              disabled={busy}
              onClick={() => (question.trim() ? run() : prompt.current?.focus())}
            >
              <ArrowUp size={18} />
            </button>
          </div>
        </div>
        <button
          title="Requires a local model server. Open setup."
          className="privacy"
          onClick={p.settings}
        >
          <ShieldCheck size={13} />
          <span>Local only · {p.config.routes[feature] ? model.model : 'LFM3 Omni'}</span>
        </button>
      </div>
    </aside>
  )
}
