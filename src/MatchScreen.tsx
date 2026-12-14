import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  NotebookPen,
  Lightbulb,
  Layers,
  Sun,
  Orbit,
  Waves,
  Sparkles,
  Crosshair,
  LockKeyhole,
} from 'lucide-react'
import {
  type Match,
  type Taste,
  detail,
  findMatch,
  moods,
  purposes,
  preferenceMatch,
} from './match'
import { names } from './Charms'
import Reveal from './Reveal'
import { createTrace, type Route, type Run } from './local'
import './match.css'

type Props = {
  taste: Taste
  update: (t: Taste) => void
  voice: boolean
  route: Route | null
  trace?: (run: Run) => void
  eyes: boolean
  still: boolean
  back: () => void
  choose: () => void
  done: (result: Match) => void
}

export default function MatchScreen(p: Props) {
  const [revealing, show] = useState(false)
  const { taste, update } = p
  if (revealing) return <RevealScreen {...p} />
  const tasks = [Lightbulb, NotebookPen, BookOpen, Layers]
  const feel = [Waves, Sun, Orbit, Crosshair]
  return (
    <div className="setup-center match-quiz">
      <div className="match-rosette" aria-hidden="true">
        <span />
        <Sparkles size={37} />
        <span />
      </div>
      <h1>
        What feels like <em>you?</em>
      </h1>
      <p className="voice-deck">Two choices to find your charm. You can always change it.</p>
      <section className="quiz-picks">
        <h2>What will you make most?</h2>
        <div role="group" aria-label="Main activity">
          {purposes.map((v, i) => {
            const Icon = tasks[i]
            return (
              <button
                key={v}
                aria-pressed={taste.purpose === v}
                onClick={() => update({ ...taste, purpose: v })}
              >
                <Icon size={22} />
                {v}
              </button>
            )
          })}
        </div>
        <h2>How should it feel?</h2>
        <div role="group" aria-label="Mood">
          {moods.map((v, i) => {
            const Icon = feel[i]
            return (
              <button
                key={v}
                aria-pressed={taste.mood === v}
                onClick={() => update({ ...taste, mood: v })}
              >
                <Icon size={22} />
                {v}
              </button>
            )
          })}
        </div>
      </section>
      <div className="setup-next">
        <button className="v-round" aria-label="Previous step" onClick={p.back}>
          <ArrowLeft size={20} />
        </button>
        <button className="voice-primary" onClick={() => show(true)}>
          Find my charm <ArrowRight size={17} />
        </button>
      </div>
      <button className="quiz-skip" onClick={p.choose}>
        Choose myself
      </button>
      <small className="quiz-privacy">
        <LockKeyhole size={14} />
        {p.route
          ? 'Local d1 uses only your input preference and these two choices.'
          : 'Your choices stay here. No microphone or model needed.'}
      </small>
    </div>
  )
}
function RevealScreen({ taste, voice, route, trace, eyes, still, choose, done }: Props) {
  const [result, select] = useState<Match>()
  const [settled, settle] = useState(false)
  const [quiet] = useState(() => still || matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const abort = new AbortController()
    let timer: number | undefined
    const start = performance.now()
    const run =
      route && trace ? createTrace({ geek: true }, 'Decision', route, 'charm', trace) : undefined
    void findMatch(taste, voice, route, abort.signal, run?.report)
      .then((answer) => {
        if (abort.signal.aborted) return
        timer = window.setTimeout(
          () => select(answer),
          quiet ? 0 : Math.max(0, 620 - (performance.now() - start)),
        )
      })
      .catch(() => {
        if (!abort.signal.aborted)
          select({ charm: preferenceMatch(taste, voice), source: 'Preference', fallback: true })
      })
    return () => {
      abort.abort()
      clearTimeout(timer)
    }
  }, [taste, voice, route, quiet])
  useEffect(() => {
    if (!result) return
    if (quiet) {
      settle(true)
      return
    }
    const t = setTimeout(() => settle(true), 780)
    return () => clearTimeout(t)
  }, [result, quiet])
  useEffect(() => {
    if (!result) return
    const t = setTimeout(() => done(result), quiet ? 20 : 2550)
    return () => clearTimeout(t)
  }, [result, done, quiet])
  return (
    <div className="setup-center reveal-stage" aria-live="polite">
      <Reveal eyes={eyes} charm={result?.charm || 'bloom'} busy={!result} still={quiet} />
      <div className="reveal-caption">
        {result && settled ? (
          <>
            <h1>
              Meet <em>{names[result.charm]}.</em>
            </h1>
            <p className="voice-deck">{detail[result.charm]}</p>
          </>
        ) : (
          <>
            <h1>
              Finding your <em>match…</em>
            </h1>
            <p className="voice-deck">
              {taste.purpose} · {taste.mood} · {voice ? 'Voice first' : 'Text first'}
            </p>
          </>
        )}
      </div>
      <button className="quiz-skip" onClick={() => (result ? done(result) : choose())}>
        {result ? 'See all charms' : 'Choose myself'}
      </button>
    </div>
  )
}
