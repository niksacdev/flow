import { useState, memo } from 'react'
import MatchScreen from './MatchScreen'
import { detail, initialTaste, moods, purposes, type Taste, type Match } from './match'
import type { Route, Run } from './local'
import CharmArt, { charms, names, type Charm } from './Charms'
import {
  Check,
  ArrowRight,
  ArrowLeft,
  AudioLines,
  Keyboard,
  Mic,
  LockKeyhole,
  Volume2,
  MessagesSquare,
  Activity,
  ShieldCheck,
  Smile,
  Pause,
  Play,
  Sparkles,
  Layers3,
} from 'lucide-react'
import { hasLocalVoice } from './recorder'
import '@fontsource/lora/latin-600-italic.css'
import './voice.css'
import { Orb, PreviewButton } from './Orb'
import { desktopSnapshot } from './desktopSession'

export const styles = ['My own words', 'Short & sharp', 'Reflective', 'Playful'] as const
export type Style = (typeof styles)[number]
export type Profile = {
  taste?: Taste
  eyes: boolean
  silver: boolean
  still: boolean
  charm: Charm
  style: Style
  voice: boolean
  replies: boolean
  conversation: boolean
  manualStop?: boolean
  geek: boolean
  tools: boolean
}
export const profileKey = 'dayleaf-profile-v1'
export function recommended(): Profile {
  const desktop = desktopSnapshot()
  const voice = !!(
    (!desktop ||
      (desktop.mode !== 'off' && desktop.stage !== 'error' && desktop.stage !== 'choose')) &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    window.isSecureContext &&
    typeof MediaRecorder !== 'undefined'
  )
  return {
    eyes: true,
    silver: false,
    still: false,
    charm: 'bloom',
    style: 'My own words',
    voice,
    replies: voice && hasLocalVoice(),
    conversation: false,
    manualStop: false,
    geek: false,
    tools: true,
  }
}
export function loadProfile(): Profile | null {
  try {
    const p = JSON.parse(localStorage.getItem(profileKey) || 'null')
    if (
      p &&
      ['voice', 'replies', 'conversation', 'geek', 'tools'].every((k) => typeof p[k] === 'boolean')
    )
      return {
        ...p,
        taste:
          purposes.includes(p.taste?.purpose) && moods.includes(p.taste?.mood)
            ? { purpose: p.taste.purpose, mood: p.taste.mood }
            : undefined,
        eyes: p.eyes === true,
        manualStop: p.manualStop === true,
        silver: p.silver === true,
        still: p.still === true,
        charm: charms.includes(p.charm) ? p.charm : 'bloom',
        style: styles.includes(p.style) ? p.style : styles[0],
      }
  } catch {}
  return null
}
export function Wordmark() {
  return (
    <span className="spoken-logo">
      <svg viewBox="0 0 40 40" width={36} height={36} aria-hidden="true">
        <g
          fill="none"
          stroke="#d4c7ff"
          strokeWidth="5.5"
          strokeLinecap="round"
          transform="rotate(-14 20 20)"
        >
          <path d="M5 16 Q12 5 20 13 T35 10 M5 28 Q12 17 20 25 T35 22" />
        </g>
      </svg>
      Flow
    </span>
  )
}
export const Sky = memo(function Sky() {
  return (
    <div className="aurora" aria-hidden="true">
      <svg viewBox="0 0 1440 500" preserveAspectRatio="none">
        <defs>
          <linearGradient id="silk">
            <stop stopColor="#7cbdfb" />
            <stop offset="0.23" stopColor="#9c84ff" />
            <stop offset=".51" stopColor="#7b71d3" stopOpacity=".1" />
            <stop offset=".78" stopColor="#cc80ee" />
            <stop offset="1" stopColor="#fd9b86" />
          </linearGradient>
        </defs>
        {Array.from({ length: 74 }, (_, i) => {
          const t = i / 74
          return (
            <path
              key={i}
              stroke="url(#silk)"
              strokeWidth=".8"
              opacity={0.12 + 0.1 * Math.cos(t * 5)}
              fill="none"
              d={`M-60 ${105 + 240 * t} C 155 ${340 - 235 * t} 306 ${341 + 137 * t} 585 ${235 + 25 * t} S 926 ${242 - t * 152} 1110 ${246 - t * 5} S 1344 ${193 + t * 203} 1500 ${70 + t * 280}`}
            />
          )
        })}
      </svg>
    </div>
  )
})
export default function ProfileSetup({
  initial,
  trace,
  route,
  finish,
  close,
}: {
  route: Route | null
  trace?: (run: Run) => void
  initial: Profile | null
  finish: (p: Profile) => void
  close: () => void
}) {
  const [step, move] = useState(1)
  const [suggested] = useState(recommended)
  const [profile, set] = useState(initial || suggested)
  const [choseReplies, setChoseReplies] = useState(false)
  const [taste, setTaste] = useState(initial?.taste ?? initialTaste)
  const [quiz, ask] = useState(false)
  const [match, setMatch] = useState<Match>()
  const displayStep = quiz ? 2 : step === 1 ? 1 : step + 1
  const showQuiz = () => {
    ask(true)
    move(2)
  }
  const skipMatch = () => {
    set({ ...profile, taste: undefined })
    setMatch(undefined)
    ask(false)
    move(2)
  }
  const chooseMatch = (result: Match) => {
    set({ ...profile, taste, charm: result.charm })
    setMatch(result)
    ask(false)
    move(2)
  }
  const order = match ? [match.charm, ...charms.filter((c) => c !== match.charm)] : charms
  const options = [
    ['replies', 'Spoken replies', 'Use an offline system voice when available.', Volume2],
    [
      'manualStop',
      'Wait through pauses',
      'Stop commands yourself. The two-minute limit still applies.',
      Mic,
    ],
    [
      'conversation',
      'Listen for follow-ups',
      'After a question, listen again for up to 15 seconds.',
      MessagesSquare,
    ],
    ['tools', 'Note tools', 'Search the chosen text and draft edits for review.', Layers3],
    ['geek', 'Geek mode', 'See tokens, timing and tool use on this device.', Activity],
  ] as const
  return (
    <div
      className={
        'voice-world setup screen' +
        step +
        (match ? ' matched' : '') +
        (profile.silver ? ' silver' : '') +
        (profile.still ? ' still' : '')
      }
    >
      <Sky />
      <div className="voice-header">
        <Wordmark />
        <div className="stepper" aria-label={'Step ' + displayStep + ' of 4'}>
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className={n <= displayStep ? 'reached' : ''} />
          ))}
        </div>
        <button
          className="skip"
          onClick={() =>
            initial ? close() : finish({ ...profile, replies: choseReplies && profile.replies })
          }
        >
          {initial ? 'Cancel' : 'Skip setup'}
          <ArrowRight size={16} />
        </button>
      </div>
      {quiz ? (
        <MatchScreen
          voice={profile.voice}
          taste={taste}
          update={setTaste}
          route={route}
          trace={trace}
          eyes={profile.eyes}
          still={profile.still}
          back={() => {
            ask(false)
            move(1)
          }}
          choose={skipMatch}
          done={chooseMatch}
        />
      ) : (
        <>
          <div className="setup-center">
            {step !== 2 && <Orb eyes={profile.eyes} charm={profile.charm} />}
            {step === 1 ? (
              <>
                <h1>
                  How do you want to <em>create?</em>
                </h1>
                <p className="voice-deck">
                  Choose your default. Switch between voice and text anytime.
                </p>
                <div className="choices" role="radiogroup" aria-label="Preferred input">
                  {[true, false].map((voice, i) => {
                    const Icon = voice ? AudioLines : Keyboard
                    return (
                      <label
                        className={'choice' + (profile.voice === voice ? ' chosen' : '')}
                        key={i}
                      >
                        <input
                          type="radio"
                          aria-label={voice ? 'Voice first' : 'Text first'}
                          name="preference"
                          checked={profile.voice === voice}
                          onChange={() => {
                            setChoseReplies(false)
                            setMatch(undefined)
                            set({
                              ...profile,
                              voice,
                              replies: voice && hasLocalVoice(),
                              conversation: false,
                            })
                          }}
                        />
                        <div className="checkmark">
                          {profile.voice === voice && <Check size={14} strokeWidth={3} />}
                        </div>
                        <Icon size={27} strokeWidth={1.8} />
                        <b>
                          {voice ? 'Voice first' : 'Text first'}
                          {suggested.voice === voice && <span>Suggested</span>}
                        </b>
                        <small>
                          {voice
                            ? 'Turn thoughts into notes, journals and posts.'
                            : 'Start with your keyboard. Use voice anytime.'}
                        </small>
                      </label>
                    )
                  })}
                </div>
              </>
            ) : step === 2 ? (
              <>
                <h1>
                  {match ? (
                    <>
                      {profile.charm === match.charm ? 'Meet' : 'You chose'}{' '}
                      <em>{names[profile.charm]}.</em>
                    </>
                  ) : (
                    <>
                      Pick your <em>charm.</em>
                    </>
                  )}
                </h1>
                {match ? (
                  <p className="match-result">
                    <b
                      title={
                        match.fallback
                          ? 'd1 unavailable or uncertain. Based on your selections.'
                          : undefined
                      }
                    >
                      {profile.charm === match.charm ? match.source + ' match' : 'Your pick'}
                    </b>
                    {detail[profile.charm]} <button onClick={showQuiz}>Try again</button>
                  </p>
                ) : (
                  initial && (
                    <button className="quiz-rematch" onClick={showQuiz}>
                      Find my charm
                    </button>
                  )
                )}
                <div className="charm-options">
                  <div role="group" aria-label="Charm finish">
                    <button
                      aria-pressed={!profile.silver}
                      onClick={() => set({ ...profile, silver: false })}
                    >
                      <span />
                      Color
                    </button>
                    <button
                      aria-pressed={profile.silver}
                      onClick={() => set({ ...profile, silver: true })}
                    >
                      <span />
                      Silver
                    </button>
                  </div>
                  <button
                    type="button"
                    className="eyes-choice"
                    aria-pressed={profile.eyes}
                    onClick={() => set({ ...profile, eyes: !profile.eyes })}
                  >
                    <Smile size={16} aria-hidden="true" />
                    Face
                  </button>
                  <button
                    type="button"
                    className="motion-choice"
                    title={profile.still ? 'Resume motion' : 'Pause motion'}
                    aria-label={profile.still ? 'Resume motion' : 'Pause motion'}
                    aria-pressed={profile.still}
                    onClick={() => set({ ...profile, still: !profile.still })}
                  >
                    {profile.still ? (
                      <Play size={15} aria-hidden="true" />
                    ) : (
                      <Pause size={15} aria-hidden="true" />
                    )}
                    {profile.still ? 'Resume motion' : 'Pause motion'}
                  </button>
                  <PreviewButton eyes={profile.eyes} charm={profile.charm} still={profile.still} />
                </div>
                <div className="charm-choices" role="radiogroup" aria-label="Choose a charm">
                  {order.map((c) => (
                    <label
                      className={
                        (profile.charm === c ? 'picked' : '') +
                        (match?.charm === c ? ' recommended' : '')
                      }
                      key={c}
                    >
                      <input
                        type="radio"
                        name="charm"
                        aria-label={names[c]}
                        checked={profile.charm === c}
                        onChange={() => set({ ...profile, charm: c })}
                      />
                      <div>
                        <CharmArt eyes={profile.eyes} charm={c} active={profile.charm === c} />
                      </div>
                      <b>{names[c]}</b>
                    </label>
                  ))}
                </div>
                <div className="feature-choices">
                  <label className="writing-style">
                    <Sparkles size={20} />
                    <b>Writing style</b>
                    <select
                      aria-label="Writing style"
                      value={profile.style}
                      onChange={(e) => set({ ...profile, style: e.target.value as Style })}
                    >
                      {styles.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  {options.map(([key, title, hint, Icon]) => (
                    <label key={key}>
                      <Icon size={20} />
                      <div>
                        <b>{title}</b>
                        <small>{hint}</small>
                      </div>
                      <input
                        type="checkbox"
                        checked={profile[key]}
                        aria-label={title}
                        onChange={(e) => {
                          if (key === 'replies') setChoseReplies(true)
                          set({ ...profile, [key]: e.target.checked })
                        }}
                      />
                    </label>
                  ))}
                </div>
              </>
            ) : (
              <>
                <h1>
                  Make it <em>yours.</em>
                </h1>
                <p className="voice-deck">Review your setup. Your profile stays on this device.</p>
                <div className="feature-choices summary-box">
                  <div>
                    <Sparkles size={19} />
                    <b>
                      {profile.silver ? 'Silver ' : ''}
                      {names[profile.charm]} charm
                    </b>
                    <span>{profile.style}</span>
                  </div>
                  <div>
                    <Mic size={19} />
                    <b>Default input</b>
                    <span>{profile.voice ? 'Voice first' : 'Text first'}</span>
                  </div>
                  <div>
                    <Sparkles size={19} />
                    <b>Assistant</b>
                    <span>{profile.tools ? 'Local model + tools' : 'Local model'}</span>
                  </div>
                  <div>
                    <Volume2 size={19} />
                    <b>Replies</b>
                    <span>{profile.replies ? 'Voice when available' : 'On screen'}</span>
                  </div>
                  <div>
                    <MessagesSquare size={19} />
                    <b>Follow-up listening</b>
                    <span>{profile.conversation ? 'On after questions' : 'Off'}</span>
                  </div>
                  <div>
                    <Activity size={19} />
                    <b>Geek mode</b>
                    <span>{profile.geek ? 'On' : 'Off'}</span>
                  </div>
                </div>
              </>
            )}
            <div className="setup-next">
              {step > 1 && (
                <button
                  className="v-round"
                  aria-label="Previous step"
                  onClick={() => (step === 2 && !initial ? showQuiz() : move(step - 1))}
                >
                  <ArrowLeft size={20} />
                </button>
              )}
              <button
                className="voice-primary"
                onClick={() =>
                  step === 3
                    ? finish(profile)
                    : step === 1 && !initial
                      ? showQuiz()
                      : move(step + 1)
                }
              >
                {step === 3 ? (initial ? 'Save profile' : 'Open Flow') : 'Continue'}{' '}
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
          <footer className="privacy-voice">
            {step === 1 ? <LockKeyhole size={14} /> : <ShieldCheck size={15} />}
            {step === 1
              ? 'Your microphone stays off until you tap the mic.'
              : 'Voice transcription needs a local audio model. Typing works offline.'}
          </footer>
        </>
      )}
    </div>
  )
}
