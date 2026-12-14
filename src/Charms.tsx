import { memo, useId } from 'react'
import './charms.css'

export type Charm = 'bloom' | 'star' | 'jelly' | 'planet' | 'wave'
export const charms: Charm[] = ['bloom', 'star', 'jelly', 'planet', 'wave']
export const names: Record<Charm, string> = {
  bloom: 'Bloom',
  star: 'Sunny',
  jelly: 'Jelly',
  planet: 'Orbit',
  wave: 'Wave',
}

type Features = { eyes: boolean }
type Palette = [string, string, string, string]
function Soft({
  id,
  colors,
  cx = 0.4,
  cy = 0.26,
  r = 0.74,
}: {
  id: string
  colors: Palette
  cx?: number
  cy?: number
  r?: number
}) {
  return (
    <radialGradient id={id} cx={cx} cy={cy} r={r}>
      <stop offset="0" stopColor={colors[0]} />
      <stop offset=".48" stopColor={colors[1]} />
      <stop offset=".83" stopColor={colors[2]} />
      <stop offset="1" stopColor={colors[3]} />
    </radialGradient>
  )
}
function Wash({ id, color, opacity = 0.7 }: { id: string; color: string; opacity?: number }) {
  return (
    <radialGradient id={id}>
      <stop offset=".2" stopColor={color} stopOpacity={opacity} />
      <stop offset=".65" stopColor={color} stopOpacity={opacity * 0.63} />
      <stop offset="1" stopColor={color} stopOpacity="0" />
    </radialGradient>
  )
}
const paint = (id: string) => 'url(#' + id + ')'
const iris: Record<Charm, [string, string, string]> = {
  bloom: ['#442236', '#955039', '#ffc575'],
  star: ['#492338', '#9c522c', '#ffd572'],
  jelly: ['#312339', '#5b4654', '#ffba87'],
  planet: ['#37223e', '#733e55', '#ffb181'],
  wave: ['#332039', '#5d4051', '#ffbc82'],
}

// One silhouette per eye. Keep both catchlights on the same side, as if lit
// by the same window. The cheeks and smile stay aligned as the charm moves.
function Face({
  charm,
  x,
  y,
  scale = 1,
  tilt = 0,
}: {
  charm: Charm
  x: number
  y: number
  scale?: number
  tilt?: number
}) {
  const id = useId()
  const [rim, base, amber] = iris[charm]
  const happy = charm === 'star' || charm === 'wave'
  const soft = charm === 'jelly' || charm === 'bloom'
  const lashes = charm === 'bloom' || charm === 'jelly'
  const sides = [-1, 1]
  return (
    <g
      className="charm-eyes"
      transform={'translate(' + x + ' ' + y + ') rotate(' + tilt + ') scale(' + scale + ')'}
    >
      <defs>
        <linearGradient id={id + 'iris'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={rim} />
          <stop offset=".42" stopColor="#291524" />
          <stop offset=".77" stopColor={base} />
          <stop offset="1" stopColor={amber} />
        </linearGradient>
        <Wash id={id + 'cheek'} color="#ff7784" opacity={soft ? 0.82 : 0.75} />
      </defs>
      {sides.map((s) => (
        <g key={s} transform={'translate(' + s * 37 + ' 15)'}>
          <ellipse rx="17.5" ry="11" fill={paint(id + 'cheek')} />
          <g stroke="#ffebe0" strokeWidth="1.9" strokeLinecap="round" opacity=".86">
            <path d="M-3 0l1.5 -3 M2 1l1.5 -3" />
          </g>
        </g>
      ))}
      {sides.map((s) => (
        <g key={s} transform={'translate(' + s * 23 + ' 0)'}>
          <g className="ch-eye">
            <ellipse cy="1.2" rx="15.4" ry="17.6" fill="#fff7e6" opacity=".86" />
            <ellipse
              cy="-.4"
              rx="14.65"
              ry="16.5"
              fill={paint(id + 'iris')}
              stroke={rim}
              strokeWidth="1.9"
            />
            <ellipse cy="-2" rx="11.9" ry="12.95" fill="#281522" />
            <g transform={'scale(' + s + ' 1)'}>
              <path d="M-14 -4C-12 -22 13 -24 15 -3Q11 -14 2 -15Q-9 -17 -14 -4Z" fill={rim} />
              {lashes && <path d="M10 -11Q14 -9 17 -14Q19 -10 14 -7Z" fill={rim} />}
            </g>
            <path d="M-8 10Q0 15 8 10 Q0 18 -8 10" fill={amber} opacity=".93" />
            {charm === 'star' ? (
              <Starlet x={-5} y={-6.8} size={13} fill="#fffadc" angle={-10} />
            ) : (
              <circle cx="-5.2" cy="-7.2" r="5.4" fill="#fffcf4" />
            )}
            <circle cx="6" cy="3.3" r="2.45" fill="#fff6ea" />
          </g>
          <path
            className="ch-lid"
            d="M-12 2Q0 9 12 2"
            fill="none"
            stroke={rim}
            strokeWidth="3.8"
            strokeLinecap="round"
          />
          <path
            className="ch-happy-lid"
            d="M-12 4Q0 -11 12 4"
            fill="none"
            stroke={rim}
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        </g>
      ))}
      <g
        className="ch-smile"
        stroke={rim}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        {happy ? (
          <>
            <path d="M-8 15Q0 17 8 15C8 29 -8 29 -8 15Z" fill="#64303c" />
            <path d="M-4.9 21Q0 18 4.9 21Q0 27 -4.9 21Z" fill="#ff9a94" stroke="none" />
          </>
        ) : charm === 'jelly' ? (
          <path d="M-8 16 Q-5 23 0 17 Q5 23 8 16" />
        ) : (
          <path d="M-6.6 15.3C-4.4 22.3 4.4 22.3 6.6 15.3" />
        )}
      </g>
    </g>
  )
}

function Leaf({ x, y, angle, size = 1 }: { x: number; y: number; angle: number; size?: number }) {
  const id = useId()
  return (
    <g transform={'translate(' + x + ' ' + y + ') rotate(' + angle + ') scale(' + size + ')'}>
      <Soft id={id} colors={['#d9f4b2', '#b9e49d', '#8dc99b', '#73b397']} />
      <path d="M0 0C-20 -13 -14 -36 -4 -45Q0 -49 5 -44C20 -25 14 -8 0 0Z" fill={paint(id)} />
      <path d="M0 -3Q-5 -15 1 -34L2 -4Z" fill="#76ad75" opacity=".49" />
    </g>
  )
}

function Bloom({ eyes }: Features) {
  const id = useId()
  const angles = [0, 52, 102, 154, 206, 257, 309]
  const petal =
    'M-14 -27C-17 -46 -36 -66 -29 -91 C-25 -104 -13 -114 -3 -110 Q0 -109 4 -110 C21 -114 34 -97 30 -75 Q28 -62 13 -28Z'
  return (
    <>
      <defs>
        <Soft
          id={id + 'butter'}
          colors={['#fff7d3', '#ffeaaa', '#ffcf77', '#f9a467']}
          cx={0.43}
          cy={0.32}
          r={0.72}
        />
        <Wash id={id + 'blush'} color="#f55877" opacity={0.74} />
        {angles.map((angle, i) => (
          <Soft
            key={i}
            id={id + i}
            cx={0.49 - 0.16 * Math.cos((angle * Math.PI) / 180)}
            cy={0.36 + 0.09 * Math.sin((angle * Math.PI) / 180)}
            colors={
              i % 2 === 0
                ? ['#ffd6d4', '#ffafbb', '#fa829d', '#e66687']
                : ['#ffcecb', '#ff9faa', '#fb7e93', '#e16583']
            }
            r={0.71}
          />
        ))}
      </defs>
      <g className="ch-flower">
        <g transform="translate(120 121)">
          <Leaf x={33} y={-69} angle={9} size={0.79} />
          <Leaf x={31} y={-70} angle={53} size={0.73} />
          {angles.map((angle, i) => (
            <g key={i} transform={'rotate(' + (angle - 5) + ')'}>
              <g className="ch-petal" style={{ animationDelay: -i * 0.36 + 's' }}>
                <path d={petal} fill={paint(id + i)} />
                <path
                  d="M-4 -52 Q-10 -69 -5 -81Q-1 -66 2 -55 M5 -52 Q5 -66 15 -73 Q13 -59 9 -53"
                  fill="#e9667c"
                  opacity=".24"
                />
              </g>
            </g>
          ))}
          <ellipse cy="4" rx="77" ry="77" fill={paint(id + 'blush')} />
          <g className="ch-pollen">
            <circle r="58" cy="3" fill="#c94e67" opacity=".22" />
            <circle r="57" fill={paint(id + 'butter')} />
            {eyes && <Face charm="bloom" x={0} y={2} scale={1.02} />}
          </g>
        </g>
      </g>
    </>
  )
}

// Rounded points give Sunny and Orbit's little moon the same silhouette.
const starPath =
  'M120 17C138 17 145 49 156 63C167 76 211 67 222 90C234 113 194 132 187 147C182 158 204 202 181 215C162 227 138 199 120 197C102 196 73 230 54 211C39 196 59 165 51 147C43 131 3 109 18 87C31 68 64 79 82 64C96 51 98 17 120 17Z'
function Starlet({
  x,
  y,
  size,
  fill,
  angle = 0,
}: {
  x: number
  y: number
  size: number
  fill: string
  angle?: number
}) {
  return (
    <g
      transform={
        'translate(' +
        x +
        ' ' +
        y +
        ') rotate(' +
        angle +
        ') scale(' +
        size / 210 +
        ') translate(-120 -120)'
      }
    >
      <path d={starPath} fill={fill} />
    </g>
  )
}
function Sunny({ eyes }: Features) {
  const id = useId()
  return (
    <>
      <defs>
        <Soft
          id={id + 'body'}
          colors={['#fff5b7', '#ffdf73', '#ffbe5b', '#fd9656']}
          cx={0.43}
          cy={0.37}
          r={0.67}
        />
        <Soft id={id + 'pin'} colors={['#ffb6a5', '#ff9884', '#ff7d76', '#f8716e']} />
      </defs>
      <g className="ch-hop">
        <g className="ch-squash">
          <path d={starPath} fill="#ee8959" transform="translate(0 4)" />
          <path d={starPath} fill={paint(id + 'body')} />
          <path
            d="M38 84Q54 83 69 81 M107 45Q112 33 120 31 M46 113Q36 108 33 101"
            stroke="#fff3b0"
            strokeWidth="5.5"
            strokeLinecap="round"
            fill="none"
            opacity=".64"
          />
          <g transform="rotate(12 176 71)">
            <Starlet x={176} y={74} size={37} fill="#ed985b" />
            <Starlet x={176} y={71} size={37} fill={paint(id + 'pin')} />
            <Starlet x={151} y={86} size={17} fill="#fffcdd" angle={-24} />
          </g>
          {eyes && <Face charm="star" x={119} y={126} scale={1.35} />}
        </g>
      </g>
    </>
  )
}
function Jelly({ eyes }: Features) {
  const id = useId()
  const arms = [
    'M61 137C63 168 25 171 43 192',
    'M88 144C91 168 61 179 76 200Q82 207 74 215',
    'M120 141C139 175 95 183 117 220',
    'M150 140C141 172 183 179 159 211',
    'M178 135C174 161 210 169 194 193',
  ]
  const bell =
    'M30 127C27 77 62 19 120 19C177 19 213 74 210 127C209 150 186 157 173 147Q162 164 139 154Q120 171 99 154Q76 164 65 147C47 156 30 145 30 127Z'
  return (
    <>
      <defs>
        <Soft
          id={id + 'cap'}
          colors={['#e2ffed', '#a2f1d8', '#6fd7c4', '#56b9b8']}
          cx={0.4}
          cy={0.29}
          r={0.72}
        />
        <linearGradient id={id + 'arms'} x1="0" y1="0" x2="0" y2="1">
          <stop offset=".04" stopColor="#4396ac" />
          <stop offset=".47" stopColor="#74d4c9" />
          <stop offset="1" stopColor="#afedda" />
        </linearGradient>
        <Soft id={id + 'rosette'} colors={['#ffdfcd', '#ffadb0', '#ff8e9e', '#fd8e92']} />
      </defs>
      <g className="ch-swim">
        <g fill="none" strokeLinecap="round">
          {arms.map((d, i) => (
            <g key={i} className="ch-arm" style={{ animationDelay: -i * 0.52 + 's' }}>
              <path d={d} stroke={paint(id + 'arms')} strokeWidth={i === 2 ? 21 : 18} />
              <path
                d={d}
                stroke="#dcffe8"
                strokeWidth="5"
                opacity=".29"
                transform="translate(-4 0)"
              />
            </g>
          ))}
        </g>
        <g className="ch-bell">
          <path d={bell} fill="#4399ac" transform="translate(0 4)" />
          <path d={bell} fill={paint(id + 'cap')} />
          <g fill="#f9ffeb" opacity=".82">
            <ellipse cx="73" cy="57" rx="8.5" ry="5" transform="rotate(-41 73 57)" />
            <circle cx="89" cy="46" r="4.8" />
            <circle cx="92" cy="59" r="2.8" />
            <circle cx="171" cy="70" r="3.4" />
            <circle cx="181" cy="75" r="2.1" />
          </g>
          <g transform="translate(171 41) rotate(13)">
            {[0, 72, 144, 216, 288].map((a) => (
              <ellipse
                key={a}
                rx="9.8"
                ry="13"
                cy="-10"
                transform={'rotate(' + a + ')'}
                fill={paint(id + 'rosette')}
              />
            ))}
            <circle r="8.5" fill="#ffe18d" />
          </g>
          {eyes && <Face charm="jelly" x={118} y={98} scale={1.34} />}
        </g>
        <g className="ch-bubble" fill="#bff6de">
          <circle cx="215" cy="93" r="6" />
          <circle cx="220" cy="75" r="3" />
        </g>
      </g>
    </>
  )
}

function Orbit({ eyes }: Features) {
  const id = useId()
  return (
    <>
      <defs>
        <Soft
          id={id + 'globe'}
          colors={['#f4e5ff', '#dcc6ff', '#bca0ee', '#9784dc']}
          cx={0.4}
          cy={0.29}
        />
        <Soft id={id + 'moon'} colors={['#fff8cb', '#ffe892', '#ffce6c', '#ffb067']} />
        <linearGradient id={id + 'ring'} x1="0" y1="0" x2=".8" y2="1">
          <stop offset="0" stopColor="#f197ac" />
          <stop offset=".45" stopColor="#ffd4b3" />
          <stop offset=".68" stopColor="#ffe9ae" />
          <stop offset="1" stopColor="#ffa68d" />
        </linearGradient>
        <clipPath id={id + 'globeMask'}>
          <circle cx="120" cy="120" r="82" />
        </clipPath>
      </defs>
      <g className="ch-tumble">
        <g transform="rotate(-18 120 120)">
          <ellipse
            cx="120"
            cy="120"
            rx="111"
            ry="45"
            fill="none"
            stroke="#ed97ae"
            strokeWidth="15"
          />
          <circle cx="120" cy="120" r="82" fill={paint(id + 'globe')} />
          <g clipPath={'url(#' + id + 'globeMask)'}>
            <g className="ch-clouds">
              <path
                d="M52 47Q86 84 208 53M82 49Q99 62 157 51"
                stroke="#fff1f6"
                opacity=".55"
                fill="none"
                strokeWidth="8"
                strokeLinecap="round"
              />
              <path
                d="M25 162Q104 202 231 161"
                stroke="#eac0fe"
                opacity=".8"
                fill="none"
                strokeWidth="17"
              />
            </g>
            <ellipse
              cx="120"
              cy="127"
              rx="111"
              ry="45"
              fill="none"
              stroke="#8a5eb8"
              opacity=".36"
              strokeWidth="15"
            />
          </g>
          <path
            d="M9 120A111 45 0 0 0 231 120"
            stroke="#e88396"
            strokeWidth="16"
            fill="none"
            transform="translate(0 4)"
          />
          <path
            d="M9 120A111 45 0 0 0 231 120"
            stroke={paint(id + 'ring')}
            strokeWidth="16"
            fill="none"
          />
          <path
            d="M13 132C32 153 67 157 94 158"
            stroke="#ffeec7"
            strokeWidth="3.5"
            fill="none"
            opacity=".5"
          />
        </g>
        <Starlet x={57} y={84} size={18} fill="#fff4c8" angle={-16} />
        <circle cx="71" cy="74" r="3.3" fill="#ffefc5" />
        <Starlet x={158} y={154} size={15} fill="#fff6de" angle={12} />
        {eyes && <Face charm="planet" x={116} y={108} scale={1.23} tilt={-5} />}
        <g className="ch-luna">
          <Starlet x={178} y={38} size={39} fill={paint(id + 'moon')} angle={19} />
          <circle cx="195" cy="58" r="4.5" fill="#ffe599" />
        </g>
      </g>
    </>
  )
}

function Wave({ eyes }: Features) {
  const id = useId()
  const crest =
    'M204 150C207 183 179 213 119 213C60 213 25 183 25 134C25 68 86 14 147 27C174 32 196 53 194 73C192 94 167 97 157 79C147 61 126 70 133 84C144 106 199 99 204 150Z'
  return (
    <>
      <defs>
        <Soft
          id={id + 'tide'}
          colors={['#d8f5ff', '#a4deff', '#7bbff2', '#759ce3']}
          cx={0.43}
          cy={0.47}
          r={0.57}
        />
        <Soft id={id + 'foam'} colors={['#fffdf0', '#f0fcff', '#cbeffb', '#b1daf5']} />
      </defs>
      <g className="ch-wave">
        <path d={crest} fill="#688ed4" transform="translate(0 4)" />
        <path d={crest} fill={paint(id + 'tide')} />
        <g className="ch-foam">
          <path
            d="M36 88 Q52 41 95 34C105 15 134 12 148 24C165 19 186 30 187 45C210 54 208 85 190 91Q172 100 157 79C145 60 130 78 135 85C117 78 130 46 154 56Q140 42 120 52Q102 64 88 55Q75 74 59 70Q53 85 36 88Z"
            fill={paint(id + 'foam')}
          />
          <path
            d="M77 81Q86 83 96 75 M58 91l5 -1"
            stroke="#e4faff"
            opacity=".75"
            strokeWidth="6"
            fill="none"
            strokeLinecap="round"
          />
        </g>
        <g fill="#e8faff">
          <circle cx="209" cy="108" r="8.5" />
          <circle cx="218" cy="89" r="4.2" />
          <circle cx="32" cy="75" r="4.3" />
          <circle cx="42" cy="58" r="7.4" />
        </g>
        <path
          d="M40 175Q57 177 69 190Q96 180 118 195Q143 180 164 188 Q178 175 196 174C168 224 74 230 40 175Z"
          fill={paint(id + 'foam')}
        />
        {eyes && <Face charm="wave" x={112} y={137} scale={1.32} tilt={3} />}
      </g>
    </>
  )
}

const Art = {
  bloom: memo(Bloom),
  star: memo(Sunny),
  jelly: memo(Jelly),
  planet: memo(Orbit),
  wave: memo(Wave),
}
export default function CharmArt({
  charm,
  eyes = true,
  active = false,
}: {
  charm: Charm
  eyes?: boolean
  active?: boolean
}) {
  const Shape = Art[charm]
  return (
    <svg
      className={'dayleaf-charm' + (active ? ' ch-engaged' : '')}
      data-charm={charm}
      viewBox="0 0 240 240"
      aria-hidden="true"
      focusable="false"
    >
      <Shape eyes={eyes} />
    </svg>
  )
}
