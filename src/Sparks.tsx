import { memo, useId, useLayoutEffect, useRef, type CSSProperties } from 'react'
import './sparks.css'

export type SparkState =
  | 'idle'
  | 'listening'
  | 'speaking'
  | 'transcribing'
  | 'searching'
  | 'choosing'
  | 'thinking'
  | 'tool'
  | 'writing'
  | 'review'
  | 'matches'
  | 'saved'
  | 'reading'
type Active = Exclude<SparkState, 'idle'>

// Coordinates share an origin at the heart of the orb. The same strokes
// define both the final mark and the landing points for the particles.
const marks: Record<Active, string> = {
  listening: 'M-18 -3V3 M-12 -8V8 M-6 -5V5 M0 -14V14 M6 -9V9 M12 -5V5 M18 -2V2',
  speaking: 'M-12 -6V6 M-6 -13V13 M0 -7V7 M8 -9Q16 0 8 9 M14 -14Q27 0 14 14',
  transcribing:
    'M-18 -9V-5 M-12 -15V1 M-6 -12V-2 M0 -18V4 M6 -13V-1 M12 -10V-4 M-18 10H18 M-18 17H6',
  searching: 'M8 4A14 14 0 1 1 8.02 3.96 M6 6L18 18 M-12 -5Q-11 -11 -5 -12',
  choosing:
    'M0 17V8Q0 1 -8 -4L-16 -10 M-15 0L-16 -10L-6 -12 M0 8Q0 -5 8 -10L16 -15 M6 -17L16 -15L15 -5',
  thinking:
    'M-3 -16Q-2 -2 10 0Q-2 1 -3 16Q-5 1 -18 0Q-5 -1 -3 -16Z M12 -18V-8 M7 -13H17 M14 7V15 M10 11H18',
  tool: 'M-16 10L-3 -3A12 12 0 0 1 10 -18L4 -11L5 -5L11 -4L18 -11A12 12 0 0 1 3 3L-10 16Q-15 21 -18 16Q-20 13 -16 10Z',
  writing:
    'M-16 12L-13 2L6 -17Q9 -20 12 -17L16 -13Q19 -10 16 -7L-3 12L-13 15Z M3 -14L13 -4 M-12 2L-3 11 M0 17H17',
  review:
    'M-3 17H-12Q-16 17 -16 13V-13Q-16 -17 -12 -17H8Q12 -17 12 -13V-3 M-9 -8H5 M-9 -1H-3 M2 10L8 16L21 2',
  matches:
    'M-14 10Q-18 10 -18 6V-13Q-18 -17 -14 -17H6Q10 -17 10 -13 M-6 -9H14Q18 -9 18 -5V13Q18 17 14 17H-6Q-10 17 -10 13V-5Q-10 -9 -6 -9Z M-3 0H11 M-3 7H5',
  saved: 'M-17 0L-5 12L18 -12',
  reading:
    'M0 -9Q-8 -16 -20 -13V12Q-10 9 0 16Q10 9 20 12V-13Q8 -16 0 -9V16 M-13 -5L-8 -4 M8 -4L13 -5',
}

const colors: Record<Active, string> = {
  listening: '#7ceaff',
  speaking: '#ffbaec',
  transcribing: '#83e8ff',
  searching: '#9bd9ff',
  choosing: '#f9c6ff',
  thinking: '#d9bcff',
  tool: '#a2effe',
  writing: '#ffd1b7',
  review: '#ffe2aa',
  matches: '#b5baff',
  saved: '#93ffd6',
  reading: '#ffd7e8',
}

const Dust = memo(function Dust({ state }: { state: Active }) {
  const path = useRef<SVGPathElement>(null)
  const motes = useRef<SVGGElement>(null)
  useLayoutEffect(() => {
    const trace = path.current,
      particles = motes.current
    if (!trace || !particles || typeof trace.getTotalLength !== 'function') return
    const length = trace.getTotalLength()
    const count = particles.children.length
    for (let i = 0; i < count; i++) {
      const dest = trace.getPointAtLength((length * (i + 0.5)) / count)
      const point = particles.children[i] as SVGCircleElement
      point.style.setProperty('--landing', 'translate(' + dest.x + 'px,' + dest.y + 'px)')
    }
  }, [state])
  return (
    <>
      <path ref={path} d={marks[state]} opacity="0" />
      <g ref={motes} className="ds-stream">
        {Array.from({ length: 36 }, (_, i) => {
          const angle = i * 2.39996
          const r = 55 + ((i * 17) % 27)
          const position = (rad: number, a: number) =>
            'translate(' +
            (rad * Math.cos(a)).toFixed(2) +
            'px,' +
            (rad * Math.sin(a)).toFixed(2) +
            'px)'
          const style = {
            '--launch': position(r, angle),
            '--bend': position(r * 0.6, angle + 0.57),
            animationDelay: ((i * 43) % 200) + 'ms',
          } as CSSProperties
          return (
            <circle
              key={i}
              r={i % 4 === 0 ? 1.3 : 0.88}
              style={style}
              fill={i % 3 ? 'var(--spark-tint)' : 'white'}
            />
          )
        })}
      </g>
      <g className="ds-drift">
        {Array.from({ length: 15 }, (_, i) => {
          const theta = i * 2.39996
          const radius = 65 + ((i * 7) % 17)
          return (
            <g
              key={i}
              transform={`translate(${radius * Math.cos(theta)} ${radius * Math.sin(theta)})`}
            >
              <path
                style={{ animationDelay: -(i * 0.66) + 's' }}
                fill={i % 2 ? 'var(--spark-tint)' : 'white'}
                d={
                  i % 4 === 0
                    ? 'M0 -4Q.42 -.4 3.2 0Q.4 .4 0 4Q-.4 .4 -3.2 0Q-.4 -.4 0 -4'
                    : 'M-1 0A1 1 0 1 1 1 0A1 1 0 1 1 -1 0'
                }
              />
            </g>
          )
        })}
      </g>
    </>
  )
})

function Wave({ state, level }: { state: 'listening' | 'speaking'; level: number }) {
  const speaking = state === 'speaking'
  const amplitude = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0
  const heights = speaking ? [9, 17, 11] : [4, 10, 7, 18, 12, 8, 4]
  return (
    <>
      {heights.map((h, i) => {
        const x = 6 * (i - (speaking ? 2 : 3))
        const height = speaking ? h : 2.3 + h * Math.sqrt(amplitude) * 0.92
        return (
          <path
            key={i}
            className={speaking ? 'ds-voice' : 'ds-level'}
            d={`M${x} -1 V1`}
            style={
              {
                '--peak': height,
                '--still': Math.max(3, h * 0.72),
                animationDelay: -i * 0.25 + 's',
              } as CSSProperties
            }
          />
        )
      })}
      {speaking && <path d="M8 -9Q16 0 8 9 M14 -14Q27 0 14 14" />}
    </>
  )
}

export default function Sparks({
  state,
  level,
  small = false,
  badge = false,
}: {
  state: SparkState
  level: number
  small?: boolean
  badge?: boolean
}) {
  const id = useId()
  if (state === 'idle') return null
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={'dayleaf-sparks' + (small ? ' is-small' : badge ? ' is-badge' : '')}
      viewBox="-80 -80 160 160"
      data-state={state}
      style={{ '--spark-tint': colors[state] } as CSSProperties}
    >
      <defs>
        <radialGradient id={id}>
          <stop offset="0%" stopColor="#181337" stopOpacity=".98" />
          <stop offset="40%" stopColor="#181337" stopOpacity=".85" />
          <stop offset="79%" stopColor="#26144a" stopOpacity=".34" />
          <stop offset="100%" stopColor="#241241" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g key={state}>
        {badge ? (
          <circle r="75" fill="#221d39" stroke="var(--spark-tint)" strokeWidth="5" />
        ) : (
          <circle r={small ? 70 : 54} fill={`url(#${id})`} />
        )}
        {!small && !badge && <Dust state={state} />}
        <g
          transform={small ? 'scale(2.25)' : badge ? 'scale(2)' : 'scale(1)'}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <g className="ds-sign">
            {state === 'listening' || state === 'speaking' ? (
              <Wave state={state} level={level} />
            ) : (
              <path className="ds-draw" pathLength="1" d={marks[state]} />
            )}
          </g>
        </g>
      </g>
    </svg>
  )
}
