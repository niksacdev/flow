import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MicOff, Play, RotateCcw, Square, X } from 'lucide-react'
import CharmArt, { names, type Charm } from './Charms'
import Sparks, { type SparkState } from './Sparks'
import { expressionFor } from './reactions'
import './reactions.css'

export function Orb({
  level = 0,
  active = false,
  state = 'idle',
  small = false,
  eyes = false,
  charm = 'bloom',
  blocked = false,
}: {
  charm?: Charm
  level?: number
  active?: boolean
  state?: SparkState
  small?: boolean
  eyes?: boolean
  blocked?: boolean
}) {
  const face = eyes && (!small || state === 'idle')
  return (
    <div
      className={'aura' + (active ? ' active' : '') + (small ? ' mini' : '')}
      data-expression={expressionFor(state, blocked)}
      aria-hidden="true"
    >
      <div className="ch-pose">
        <CharmArt charm={charm} eyes={face} active={active} />
      </div>
      <Sparks state={state} level={level} small={small} badge={face && !small} />
    </div>
  )
}

// Preview runs on scripted cues only. It never mounts Voice or starts capture.
const scenes = [
  { state: 'idle', name: 'Resting', duration: 3400 },
  { state: 'listening', name: 'Listening', duration: 1900 },
  { state: 'thinking', name: 'Thinking', duration: 1500 },
  { state: 'matches', name: 'Found notes', duration: 1700 },
  { state: 'speaking', name: 'Speaking', duration: 1800 },
] as const

function ReactionPreview({
  charm,
  eyes,
  still,
  close,
}: {
  charm: Charm
  eyes: boolean
  still: boolean
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [reduced, setReduced] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const quiet = still || reduced
  const [index, step] = useState(0)
  const [run, replay] = useState(0)
  const [playing, play] = useState(!quiet)
  const { state, name, duration } = scenes[index]
  // Close before React detaches the dialog so focus returns to its trigger.
  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const follow = () => {
      setReduced(media.matches)
      play(false)
    }
    media.addEventListener('change', follow)
    return () => {
      media.removeEventListener('change', follow)
      d.close()
    }
  }, [])
  useEffect(() => {
    if (!playing || quiet) return
    const timer = window.setTimeout(() => {
      if (index + 1 === scenes.length) {
        play(false)
        step(0)
      } else step(index + 1)
    }, duration)
    return () => clearTimeout(timer)
  }, [duration, index, playing, quiet])
  return (
    <dialog
      ref={ref}
      className="reaction-preview"
      aria-labelledby="reaction-heading"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div>
        <header>
          <strong id="reaction-heading">{names[charm]} preview</strong>
          <button type="button" aria-label="Close preview" onClick={close}>
            <X size={19} />
          </button>
        </header>
        <div className="preview-stage">
          <Orb
            key={run}
            eyes={eyes}
            charm={charm}
            state={state}
            level={state === 'listening' ? 0.47 : 0}
          />
          <h2 aria-live="polite">{name}</h2>
        </div>
        <nav aria-label="Preview reactions">
          {scenes.map((s, i) => (
            <button
              key={s.state}
              type="button"
              aria-pressed={i === index}
              onClick={() => {
                play(false)
                if (i === index) replay((n) => n + 1)
                step(i)
              }}
            >
              {s.name}
            </button>
          ))}
        </nav>
        <footer>
          <small>
            <MicOff size={15} />
            Microphone off
          </small>
          {!quiet && (
            <button
              type="button"
              onClick={() => {
                if (!playing) replay((n) => n + 1)
                step(0)
                play(!playing)
              }}
            >
              {playing ? <Square size={15} /> : <RotateCcw size={15} />}
              {playing ? 'Stop preview' : 'Replay'}
            </button>
          )}
        </footer>
      </div>
    </dialog>
  )
}

export function PreviewButton({
  charm,
  eyes,
  still,
}: {
  charm: Charm
  eyes: boolean
  still: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="Preview reactions"
        className="preview-choice"
        onClick={() => setOpen(true)}
      >
        <Play size={15} aria-hidden="true" />
        Preview
      </button>
      {open && (
        <ReactionPreview charm={charm} eyes={eyes} still={still} close={() => setOpen(false)} />
      )}
    </>
  )
}
