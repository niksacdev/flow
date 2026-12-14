import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  ArrowRight,
  Check,
  Download,
  LockKeyhole,
  AlertCircle,
  AudioLines,
  Sparkles,
} from 'lucide-react'
import type { DesktopState } from './desktop'
import { changeModels, connectDesktop, desktopSnapshot, observeDesktop } from './desktopSession'
import { Orb } from './Orb'
import { Sky, Wordmark } from './Profile'
import './desktop.css'

const plans = {
  ensemble: {
    title: 'Voice, writing & smart commands',
    name: 'LFM3 Omni + d1',
    size: '2.5 GB',
    Icon: Sparkles,
  },
  omni: { title: 'Voice & writing', name: 'LFM3 Omni', size: '1.4 GB', Icon: AudioLines },
}
const phases = {
  checking: 'Checking this Mac',
  downloading: 'Downloading',
  verifying: 'Verifying files',
  starting: 'Starting local AI',
}
function percent(state: DesktopState) {
  if (!state.total || state.completed === undefined) return
  return Math.min(100, Math.floor((100 * state.completed) / state.total))
}
function bytes(n: number) {
  return n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : Math.floor(n / 1e6) + ' MB'
}
function Progress({ state }: { state: DesktopState }) {
  if (!(state.stage in phases)) return null
  const value = percent(state)
  const label = phases[state.stage as keyof typeof phases]
  return (
    <div className="model-progress">
      <div role="status">
        {label}
        {state.file && <span> · {state.file}</span>}
      </div>
      <progress max={100} value={value} aria-label="Model setup progress" />
      {value !== undefined && (
        <div className="model-bytes">
          <span>
            {bytes(state.completed!)} of {bytes(state.total!)}
          </span>
          <b>{value}%</b>
        </div>
      )}
    </div>
  )
}
function ModelControls({ state, proceed }: { state: DesktopState; proceed?: () => void }) {
  const [selected, select] = useState<'omni' | 'ensemble'>(
    state.mode === 'omni' ? 'omni' : 'ensemble',
  )
  const main = proceed ? 'voice-primary' : 'primary'
  const secondary = proceed ? 'skip' : 'link'
  const { stage, mode } = state
  const plan = plans[mode === 'off' ? selected : mode]
  function skip() {
    void changeModels('off')
    proceed?.()
  }
  if (stage === 'choose' || stage === 'off')
    return (
      <>
        <div role="radiogroup" aria-label="Local AI options" className="model-plans">
          {(['ensemble', 'omni'] as const).map((id) => {
            const { title, size, name, Icon } = plans[id]
            return (
              <label key={id}>
                <input
                  type="radio"
                  name="models"
                  aria-label={name}
                  aria-describedby={'plan-' + id}
                  checked={selected === id}
                  onChange={() => select(id)}
                />
                <Icon size={22} />
                <span id={'plan-' + id}>
                  <b>{title}</b>
                  <small>
                    {name} · {size}
                    {id === 'ensemble' && <strong>Recommended</strong>}
                  </small>
                </span>
                <i>{id === selected && <Check size={14} />}</i>
              </label>
            )
          })}
        </div>
        <div className="model-actions">
          <button className={main} onClick={() => changeModels(selected)}>
            <Download size={17} /> Download {plans[selected].size}
          </button>
          {proceed && (
            <button className={secondary} onClick={skip}>
              Write without AI
            </button>
          )}
        </div>
        <small className="model-disclosure">
          Flow gets the models from Hugging Face and checks each file.
        </small>
      </>
    )
  if (stage === 'ready')
    return (
      <>
        <div className="model-ready" role="status">
          <Check size={17} /> {plan.name} is ready
        </div>
        <div className="model-actions">
          {proceed ? (
            <button className={main} onClick={proceed}>
              Continue <ArrowRight size={17} />
            </button>
          ) : (
            <>
              <button
                className={main}
                onClick={() => changeModels(mode === 'ensemble' ? 'omni' : 'ensemble')}
              >
                {mode === 'ensemble' ? 'Use Omni only' : 'Add d1 · 1.1 GB'}
              </button>
              <button className={secondary} onClick={() => changeModels('off')}>
                Stop Flow models
              </button>
            </>
          )}
        </div>
        {!proceed && (
          <small>
            Flow keeps downloaded files on this Mac when you switch models or turn them off.
          </small>
        )}
      </>
    )
  if (stage === 'error')
    return (
      <>
        <div className="model-failure" role="alert">
          <AlertCircle size={18} />
          {state.error || 'Model setup stopped. Check your connection and try again.'}
        </div>
        <div className="model-actions">
          <button className={main} onClick={() => changeModels(mode === 'off' ? selected : mode)}>
            Try again
          </button>
          {mode === 'ensemble' && (
            <button className={secondary} onClick={() => changeModels('omni')}>
              Use Omni only
            </button>
          )}
          <button className={secondary} onClick={skip}>
            Write without AI
          </button>
        </div>
      </>
    )
  return (
    <>
      <Progress state={state} />
      <div className="model-actions">
        {proceed && (
          <button className={main} onClick={proceed}>
            Continue in background <ArrowRight size={17} />
          </button>
        )}
        <button className={secondary} onClick={() => changeModels('cancel')}>
          Cancel setup
        </button>
      </div>
    </>
  )
}

function Welcome({ proceed }: { proceed: () => void }) {
  const state = useSyncExternalStore(observeDesktop, desktopSnapshot)!
  const choose = state.stage === 'choose'
  const ready = state.stage === 'ready'
  const error = state.stage === 'error'
  return (
    <div className="voice-world mac-setup">
      <Sky />
      <div className="voice-header">
        <Wordmark />
        <div className="model-private">
          <LockKeyhole size={14} /> On this Mac
        </div>
      </div>
      <div className="setup-center">
        <Orb eyes state={ready ? 'matches' : 'idle'} />
        <h1>
          {choose ? (
            <>
              Write with <em>your voice.</em>
            </>
          ) : ready ? (
            <>
              You’re <em>all set.</em>
            </>
          ) : error ? (
            <>
              Let’s <em>try again.</em>
            </>
          ) : (
            <>
              Setting up <em>local AI.</em>
            </>
          )}
        </h1>
        <p className="voice-deck">
          {choose
            ? 'Download once to turn spoken thoughts into notes and drafts, even offline.'
            : ready
              ? 'Your notes and recordings stay on this Mac.'
              : error
                ? 'You can finish setup later in Settings → Models.'
                : 'Keep writing while Flow finishes. Check progress in Settings → Models.'}
        </p>
        <ModelControls state={state} proceed={proceed} />
      </div>
    </div>
  )
}

// Gate the initial choice once. Returning to a choice through Settings must
// never replace a writing session, even if a background download fails.
export function DesktopSetup({ children }: { children: ReactNode }) {
  const [screen, show] = useState<'loading' | 'welcome' | 'app'>('loading')
  useEffect(
    () =>
      connectDesktop((state) =>
        show(state.stage === 'choose' || state.stage === 'error' ? 'welcome' : 'app'),
      ),
    [],
  )
  if (screen === 'loading')
    return (
      <div className="voice-world mac-setup">
        <div className="setup-center" role="status">
          <Wordmark />
        </div>
      </div>
    )
  if (screen === 'welcome') return <Welcome proceed={() => show('app')} />
  return children
}
export function DesktopSettings() {
  const state = useSyncExternalStore(observeDesktop, desktopSnapshot)
  return (
    state && (
      <section className="routeform model-settings" aria-label="Models on this Mac">
        <ModelControls state={state} />
      </section>
    )
  )
}
export function DesktopStatus({ open }: { open: () => void }) {
  const state = useSyncExternalStore(observeDesktop, desktopSnapshot)
  if (!state || state.stage === 'ready') return null
  const value = percent(state)
  const label =
    state.stage === 'error'
      ? 'Retry setup'
      : state.stage === 'off' || state.stage === 'choose'
        ? 'Set up AI'
        : value === undefined
          ? 'Setting up'
          : 'AI ' + value + '%'
  return (
    <button aria-label="Model setup" title={label} onClick={open}>
      <Download size={16} />
      <span>{label}</span>
    </button>
  )
}
