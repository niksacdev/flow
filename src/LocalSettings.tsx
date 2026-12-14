import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Bot,
  Check,
  ChevronDown,
  Clock3,
  Cpu,
  ImageIcon,
  Mic,
  Film,
  Type,
  Wrench,
  RotateCcw,
  ShieldCheck,
  Link,
  SlidersHorizontal,
} from 'lucide-react'
import { defaultAI, listModels } from './ai'
import { budgets, budgetLabels, type BudgetKey } from './latency'
import {
  quickAIEnabled,
  features,
  defaults,
  routeFor,
  defaultDecision,
  decisionRoute,
  validRoute,
  totals,
  type Preferences,
  type Run,
  type Feature,
  type Route,
} from './local'
import './local.css'
import { DesktopSettings } from './DesktopModels'

export type Panel = 'Workspace' | 'Models' | 'Geek mode' | 'Obsidian' | 'Commands'
export type Controls = { config: Preferences; setConfig: (config: Preferences) => void }
const icons = { Text: Type, Vision: ImageIcon, Audio: Mic, Video: Film }
const explanation = {
  Text: 'Writing, questions, planning and research',
  Vision: 'Screenshots, scans and photographs',
  Audio: 'Transcription and recorded speech',
  Video: 'Silent frames or a full clip with audio',
}
// A connection check belongs to the current fields only. Changing them or
// leaving the panel must not display a result from a different endpoint.
function useDiscovery(route: Route, enabled: boolean) {
  const current = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => current.current?.abort(), [route.model, route.port, enabled])
  return async () => {
    current.current?.abort()
    const controller = new AbortController()
    current.current = controller
    const models = await listModels(route, controller.signal)
    controller.signal.throwIfAborted()
    return models
  }
}
function FeatureCard({ feature, config, setConfig }: Controls & { feature: Feature }) {
  const current = config.routes[feature]
  const [useDefault, setDefault] = useState(!current)
  const [draft, setDraft] = useState<Route>(
    current || { model: defaultAI.model, port: defaultAI.port, tools: true },
  )
  const [message, setMessage] = useState('')
  const [ids, setIds] = useState<string[]>([])
  const [checking, check] = useState(false)
  const selected = useDefault
    ? { model: defaultAI.model, port: defaultAI.port, tools: true }
    : draft
  const discoverCurrent = useDiscovery(selected, useDefault)
  const dirty = useDefault
    ? !!current
    : !current ||
      draft.model !== current.model ||
      draft.port !== current.port ||
      draft.tools !== current.tools
  async function discover() {
    check(true)
    setMessage('Checking local models…')
    setIds([])
    try {
      const results = await discoverCurrent()
      setIds(results)
      setMessage(
        results.includes(selected.model.trim())
          ? 'Connected to ' + selected.model
          : results.length
            ? 'Choose an available model below.'
            : 'No models available on this port.',
      )
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMessage((e as Error).message)
    } finally {
      check(false)
    }
  }
  function save() {
    const routes = { ...config.routes }
    if (useDefault) delete routes[feature]
    else {
      if (!validRoute(draft)) return
      routes[feature] = { ...draft, model: draft.model.trim() }
      setDraft(routes[feature]!)
    }
    setConfig({ ...config, routes })
    setMessage(feature + ' model saved.')
  }
  return (
    <div className="routeform">
      <div className="line">
        <b>{feature} model</b>
        <div className="flex" />
        <label className="toggle">
          <input
            type="checkbox"
            checked={useDefault}
            onChange={() => {
              setDefault(!useDefault)
              setIds([])
              setMessage('')
            }}
          />
          Use LFM3 default
        </label>
      </div>
      <small>{explanation[feature]}</small>
      {useDefault ? (
        <div className="line engine">
          <Bot size={18} />
          <b>LFM3 Omni 2B</b>
          <div className="flex" />
          <code>127.0.0.1:8080</code>
        </div>
      ) : (
        <>
          <div className="fields">
            <label>
              Model ID
              <input
                className="field"
                value={draft.model}
                maxLength={255}
                spellCheck={false}
                onChange={(e) => {
                  setDraft({ ...draft, model: e.target.value })
                  setMessage('')
                }}
              />
            </label>
            <label>
              Port
              <input
                className="field"
                type="number"
                min={1024}
                max={65535}
                value={draft.port || ''}
                onChange={(e) => {
                  setIds([])
                  setMessage('')
                  setDraft({ ...draft, port: +e.target.value })
                }}
              />
            </label>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={draft.tools}
              onChange={(e) => setDraft({ ...draft, tools: e.target.checked })}
            />
            Allow tools
          </label>
          <small>
            Use a trusted OpenAI-compatible server on 127.0.0.1. Turn tools off for models without
            function calling.
          </small>
        </>
      )}
      {feature === 'Video' && (
        <label className="toggle">
          <input
            type="checkbox"
            checked={config.video === 'native'}
            onChange={(e) =>
              setConfig({ ...config, video: e.target.checked ? 'native' : 'frames' })
            }
          />
          Send full video with sound (requires FFmpeg)
        </label>
      )}
      {feature === 'Video' && config.video === 'frames' && (
        <small>By default, the assistant sees up to six stills without sound.</small>
      )}
      <div className="line route-actions">
        <button
          disabled={
            checking ||
            !Number.isInteger(selected.port) ||
            selected.port < 1024 ||
            selected.port > 65535
          }
          className="link"
          onClick={discover}
        >
          <Link size={14} />
          {useDefault ? 'Check connection' : 'Find models'}
        </button>
        <div className="flex" />
        {dirty && (
          <button className="primary" disabled={!validRoute(selected) || checking} onClick={save}>
            <Check size={15} />
            Save model
          </button>
        )}
      </div>
      {message && (
        <div role="status" className="hintline">
          {message}
        </div>
      )}
      {!useDefault && ids.length > 0 && (
        <div className="serverids">
          {ids.map((id) => (
            <button
              key={id}
              onClick={() => {
                setDraft({ ...draft, model: id })
                setMessage('')
              }}
            >
              {id}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
function Decisions({ config, setConfig }: Controls) {
  const current = decisionRoute(config)
  const [draft, edit] = useState(current || defaultDecision)
  const [status, notify] = useState('')
  const [busy, setBusy] = useState(false)
  const discoverCurrent = useDiscovery(draft, !!current)
  async function check() {
    setBusy(true)
    notify('')
    try {
      const models = await discoverCurrent()
      notify(
        models.includes(draft.model.trim())
          ? 'Model ID found. Routing needs llama.cpp /v1/systemone.'
          : 'Available models on this port — ' + (models.join(', ') || 'none'),
      )
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="routeform decisions">
      <div className="line">
        <b>Command and writing decisions</b>
        <div className="flex" />
        <label className="toggle">
          <input
            type="checkbox"
            aria-label="Use d1"
            checked={!!current}
            onChange={(e) => {
              setConfig({ ...config, decision: e.target.checked ? defaultDecision : null })
              edit(defaultDecision)
              notify('')
            }}
          />
          Use d1
        </label>
      </div>
      <small>
        Pair your models with a local classifier. It gets short unresolved commands, recent approved
        phrases and available actions. It can choose a layout from the start of a freeform thought.
        You choose what to save.
      </small>
      {current && (
        <>
          <div className="fields">
            <label>
              Decision model ID
              <input
                className="field"
                maxLength={255}
                value={draft.model}
                onChange={(e) => {
                  edit({ ...draft, model: e.target.value })
                  notify('')
                }}
              />
            </label>
            <label>
              Decision port
              <input
                className="field"
                type="number"
                min={1024}
                max={65535}
                value={draft.port || ''}
                onChange={(e) => {
                  edit({ ...draft, port: Number(e.target.value) })
                  notify('')
                }}
              />
            </label>
          </div>
          <div className="line">
            <button className="link" disabled={busy || !validRoute(draft)} onClick={check}>
              Check decision model
            </button>
            <button
              className="primary"
              disabled={!validRoute(draft)}
              onClick={() => {
                setConfig({ ...config, decision: { ...draft, model: draft.model.trim() } })
                notify('Decision model saved.')
              }}
            >
              Save decision model
            </button>
          </div>
          <small role="status">
            {status ||
              (window.flowDesktop
                ? 'Choose Omni with d1 on this Mac or use your own local d1 server.'
                : 'Start the ensemble on your Mac or run a compatible local d1 server.')}
          </small>
        </>
      )}
    </div>
  )
}
export function Models(p: Controls) {
  const [feature, setFeature] = useState<Feature>('Text')
  return (
    <section className="localprefs">
      <div className="line">
        <Cpu size={18} />
        <b>Local models</b>
      </div>
      <DesktopSettings />
      <p>One instance of LFM3 Omni handles all four inputs. Choose an input to change its model.</p>
      <div className="routes">
        {features.map((name) => {
          const Icon = icons[name]
          return (
            <button
              key={name}
              aria-label={name}
              aria-pressed={name === feature}
              onClick={() => setFeature(name)}
            >
              <span className="line">
                <Icon size={16} />
                {name}
              </span>
              <span className="routeid" title={routeFor(p.config, name).model}>
                {p.config.routes[name]?.model || 'LFM3 Omni'}
              </span>
            </button>
          )
        })}
      </div>
      <FeatureCard key={feature} feature={feature} {...p} />
      <div className="routeform">
        <label className="toggle">
          <input
            type="checkbox"
            checked={quickAIEnabled(p.config)}
            onChange={(e) => p.setConfig({ ...p.config, quickAI: e.target.checked })}
          />
          Improve quick actions with local AI
        </label>
        <small>
          See instant results first. The Text model can also suggest a summary, tasks or tags from
          your selection or current note, or tag a completed dictation. While you pause, d1 or the
          Text model can suggest writing tools using up to 320 characters from your draft. Flow
          gives it up to {budgets.summary / 1000} seconds to respond.
        </small>
      </div>
      <Decisions {...p} />
      <div className="prefFoot">
        {!window.flowDesktop && (
          <a href="/models.txt" target="_blank" rel="noreferrer">
            Setup guide <ArrowUpRight size={13} />
          </a>
        )}
        <button
          onClick={() =>
            p.setConfig({
              ...p.config,
              routes: {},
              video: 'frames',
              decision: null,
              quickAI: false,
            })
          }
        >
          <RotateCcw size={13} />
          Reset all models
        </button>
      </div>
    </section>
  )
}
function amount(n?: number) {
  return n !== undefined ? n.toLocaleString(undefined, { maximumFractionDigits: 1 }) : '—'
}
function time(n?: number) {
  return n === undefined ? '—' : n < 1000 ? Math.round(n) + ' ms' : (n / 1000).toFixed(2) + ' s'
}
const totalLabel = (n?: number) => (n === undefined ? 'Tokens unavailable' : amount(n) + ' tokens')
export function RunIndicator({ run, open }: { run?: Run; open: () => void }) {
  const [ms, setMs] = useState(0)
  useEffect(() => {
    if (!run || run.status !== 'Running') return
    const t = setInterval(() => setMs(Date.now() - run.started), 200)
    return () => clearInterval(t)
  }, [run?.status, run?.id])
  const summary = totals(run?.steps || [])
  return (
    <button className="meterline" title="Open Geek mode" onClick={open}>
      <Activity size={14} />
      {run ? (
        <>
          {totalLabel(summary.tokens)} · {time(run.status === 'Running' ? ms : run.duration)} ·{' '}
          <Wrench size={12} />
          {summary.tools.length}
        </>
      ) : (
        'Geek mode · No runs yet'
      )}
    </button>
  )
}
function Trace({ run, first }: { run: Run; first: boolean }) {
  const data = totals(run.steps)
  return (
    <details open={first} className="trace">
      <summary>
        <span className="traceid">
          {run.feature} · {run.model}
        </span>
        <small>
          {run.status} · {time(run.duration)}
        </small>
        <ChevronDown size={14} />
      </summary>
      <small>
        {budgetLabels[run.budget]} · Limit {time(budgets[run.budget])}
      </small>
      <small>
        127.0.0.1:{run.port} · {new Date(run.started).toLocaleTimeString()} ·{' '}
        {totalLabel(data.tokens)}
      </small>
      <div className="metricgrid">
        <span>
          <ArrowDownLeft size={13} />
          Input<b>{amount(data.prompt)}</b>
        </span>
        <span>
          <ArrowUpRight size={13} />
          Output<b>{amount(data.completion)}</b>
        </span>
        <span>
          <Activity size={13} />
          tok/s<b>{amount(data.speed)}</b>
        </span>
        <span>
          <Wrench size={13} />
          Tools<b>{data.tools.length}</b>
        </span>
      </div>
      {run.steps.map((s, i) => (
        <div className="step" key={i}>
          <div className="line">
            <span className="stepnum">{i + 1}</span>
            <b>{s.finishReason || 'Model call'}</b>
            <div className="flex" />
            <Clock3 size={13} />
            {time(s.elapsedMs)}
          </div>
          <small>
            {s.model} · {amount(s.promptTokens)} in · {amount(s.completionTokens)} out
          </small>
          {s.firstTextMs !== undefined && <small>First text {time(s.firstTextMs)}</small>}
          <small>
            Prompt {time(s.promptMs)} · Generation {time(s.generationMs)}
          </small>
          {s.tools.map((t, j) => (
            <div key={j} className="line toolrow">
              <Wrench size={12} />
              {t.name}
              <div className="flex" />
              {time(t.elapsedMs)}
            </div>
          ))}
        </div>
      ))}
    </details>
  )
}
export function Diagnostics({
  config,
  setConfig,
  runs,
  clear,
}: Controls & { runs: Run[]; clear: () => void }) {
  return (
    <div className="localprefs">
      <label className="geekswitch">
        <Activity size={18} />
        <b>Geek mode</b>
        <span className="flex" />
        <input
          type="checkbox"
          checked={config.geek}
          onChange={(e) => {
            if (!e.target.checked) clear()
            setConfig({ ...config, geek: e.target.checked })
          }}
        />
      </label>
      <p>
        Show measured tokens, timings and tool calls for the last 12 requests. History stays in
        memory and clears when you turn this off, change workspaces or reload.
      </p>
      {config.geek && (
        <>
          <div className="line">
            <b>Run history</b>
            <div className="flex" />
            <button className="link" disabled={!runs.length} onClick={clear}>
              Clear history
            </button>
          </div>
          {runs.length ? (
            runs.map((r, i) => <Trace key={r.id} run={r} first={!i} />)
          ) : (
            <div className="emptytrace">
              <Activity size={21} />
              Send a request in Assistant to see measurements.
            </div>
          )}
          <small>
            Tokens include repeated context across steps. Speed uses model generation time. A dash
            means the server omitted a metric.
          </small>
          <details className="time-limits">
            <summary>Time limits by action</summary>
            {(Object.keys(budgets) as BudgetKey[]).map((key) => (
              <div className="line" key={key}>
                {budgetLabels[key]}
                <div className="flex" />
                {time(budgets[key])}
              </div>
            ))}
            <small>
              One limit covers the model check, preparation and all tool calls. Quick actions keep
              their instant results.
            </small>
          </details>
        </>
      )}
      <hr />
      <div className="line">
        <SlidersHorizontal size={17} />
        <b>Generation controls</b>
        <div className="flex" />
        <button
          className="link"
          onClick={() =>
            setConfig({
              ...config,
              temperature: defaults.temperature,
              maxTokens: defaults.maxTokens,
              maxSteps: defaults.maxSteps,
            })
          }
        >
          Reset
        </button>
      </div>
      {(
        [
          ['temperature', 'Temperature', 0, 2, 0.05],
          ['maxTokens', 'Output token limit', 64, 4096, 64],
          ['maxSteps', 'Model calls per request', 1, 8, 1],
        ] as const
      ).map(([key, label, min, max, step]) => (
        <label className="perf" key={key}>
          {label}
          <input
            aria-label={label}
            type="range"
            min={min}
            max={max}
            step={step}
            value={config[key]}
            onChange={(e) => setConfig({ ...config, [key]: +e.target.value })}
          />
          <output>{config[key]}</output>
        </label>
      ))}
      <small>
        Lower limits reduce wait time. Set one call for a direct answer without tools. Temperature 0
        is recommended for LFM3 Omni.
      </small>
      <div className="line hintline">
        <ShieldCheck size={15} />
        No prompts, file names or tool arguments in history.
      </div>
    </div>
  )
}
