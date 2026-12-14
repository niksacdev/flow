import { useLayoutEffect, useRef } from 'react'
import CharmArt, { type Charm } from './Charms'
import './reveal.css'

const colors: Record<Charm, string> = {
  bloom: '#ffa9b5',
  star: '#ffdc87',
  jelly: '#95e7cf',
  planet: '#c6abff',
  wave: '#93d4fc',
}
const spectrum = Object.values(colors)
const tau = Math.PI * 2
const clamp = (v: number) => Math.max(0, Math.min(1, v))
function smooth(v: number) {
  const t = clamp(v)
  return t * t * (3 - 2 * t)
}

// Stable positions keep the glints attached to the same trajectories between frames.
const dust = Array.from({ length: 104 }, (_, i) => ({
  angle: i * 2.39996,
  radius: 77 + ((i * 37) % 107),
  speed: 0.12 + 0.024 * (i % 8),
  delay: ((i * 41) % 91) / 560,
  size: 0.47 + ((i * 11) % 24) / 24,
}))

type Context = CanvasRenderingContext2D
function light(ctx: Context, x: number, y: number, r: number, color: string, opacity: number) {
  if (opacity <= 0 || r <= 0) return
  const spot = ctx.createRadialGradient(x, y, 0, x, y, r)
  spot.addColorStop(0, color)
  spot.addColorStop(0.35, color + '78')
  spot.addColorStop(1, color + '00')
  ctx.globalAlpha = clamp(opacity)
  ctx.fillStyle = spot
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
}

function twinkle(ctx: Context, x: number, y: number, r: number, lightness: number) {
  ctx.globalAlpha = clamp(lightness)
  ctx.fillStyle = '#fbf9ff'
  ctx.beginPath()
  if (r < 1.6) ctx.arc(x, y, r, 0, tau)
  else {
    ctx.moveTo(x, y - r)
    ctx.quadraticCurveTo(x + 0.07 * r, y - 0.1 * r, x + r * 0.78, y)
    ctx.quadraticCurveTo(x + 0.07 * r, y + 0.1 * r, x, y + r)
    ctx.quadraticCurveTo(x - 0.07 * r, y + 0.1 * r, x - r * 0.78, y)
    ctx.quadraticCurveTo(x - 0.07 * r, y - 0.1 * r, x, y - r)
  }
  ctx.fill()
}

// Each light leaves a soft, rounded star at the head of its trail.
function littleStar(
  ctx: Context,
  x: number,
  y: number,
  roll: number,
  size: number,
  tint: string,
  opacity: number,
) {
  light(ctx, x, y, 51 * size, tint, 0.45 * opacity)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(roll)
  ctx.scale(size, size)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = opacity
  ctx.fillStyle = tint
  ctx.beginPath()
  ctx.moveTo(0, -18)
  for (let i = 0; i < 5; i++) {
    ctx.bezierCurveTo(5, -18, 5, -11, 8, -9)
    ctx.bezierCurveTo(11, -6.82, 15.57, -10.32, 17.12, -5.56)
    ctx.rotate(tau / 5)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

// Work in a fixed 400-unit square. The orbit stays continuous when the
// parent resolves the selection, independent of model latency or frame rate.
function draw(ctx: Context, t: number, elapsed: number, tint: string) {
  const gather = smooth(elapsed / 0.62)
  const burst = clamp((elapsed - 0.47) / 1.52)
  const release = 1 - (1 - burst) ** 3
  const flash = Math.exp(-(((elapsed - 0.53) / 0.155) ** 2))
  const phase = t * 1.21 + gather * 2.4
  ctx.setTransform(2, 0, 0, 2, 400, 400)
  ctx.clearRect(-200, -200, 400, 400)
  ctx.globalCompositeOperation = 'lighter'
  light(ctx, 0, 0, 188, '#8667ff', 0.18)
  light(ctx, 0, 0, 161, tint, 0.08 + 0.29 * release)
  // Specks spiral inward, then scatter in a slower, weightier arc.
  for (const [i, d] of dust.entries()) {
    const intensity = 0.58 + 0.42 * Math.sin(i * 5 + t * (1.5 + d.speed * 7))
    const pull = smooth((elapsed - d.delay) / 0.48)
    const drift = 1 - (1 - clamp((elapsed - 0.52 - d.delay) / 1.5)) ** 3
    const a = d.angle + t * d.speed + pull * 1.32 + drift * 0.84
    const r = d.radius * (1 - pull) + (85 + d.radius * 0.52) * drift
    const x = Math.cos(a) * r
    const y = Math.sin(a) * r + drift * drift * 9
    const size = i % 10 === 0 ? 4.8 + 2.1 * intensity : d.size
    twinkle(ctx, x, y, size * (1 + flash * 0.4), (0.15 + 0.74 * intensity) * (1 - 0.46 * burst))
  }
  // Each star follows the head of its own fine, tapered light trail.
  if (gather < 1) {
    spectrum.forEach((color, i) => {
      const head = phase + (tau * i) / 5
      const radius = (113 + 12 * Math.sin(t * 1.55 + i * 2)) * (1 - gather)
      const x = radius * Math.cos(head),
        y = radius * 0.87 * Math.sin(head)
      const size = (0.95 + 0.13 * Math.sin(head)) * (1 - 0.53 * gather)
      const opacity = 1 - smooth((gather - 0.68) / 0.32)
      for (let trail = 0; trail < 3; trail++) {
        const length = 0.88 + trail * 0.22 + gather
        const gradient = ctx.createLinearGradient(
          x,
          y,
          radius * Math.cos(head - length),
          radius * 0.87 * Math.sin(head - length),
        )
        gradient.addColorStop(0, color)
        gradient.addColorStop(0.48, color + 'a8')
        gradient.addColorStop(1, color + '00')
        ctx.globalAlpha = opacity * (trail === 0 ? 0.85 : 0.43)
        ctx.lineWidth = trail === 0 ? 1.45 : 0.73
        ctx.strokeStyle = gradient
        ctx.beginPath()
        for (let j = 0; j <= 22; j++) {
          const u = j / 22,
            theta = head - u * length
          const r =
            radius + (Math.sin(u * Math.PI) * (trail - 1) * 14 + u * 43 * gather) * (1 - gather)
          ctx.lineTo(Math.cos(theta) * r, Math.sin(theta) * r * 0.87)
        }
        ctx.stroke()
      }
      littleStar(ctx, x, y, head + 0.2 * Math.sin(t * 3 + i), size, color, opacity)
    })
  }
  if (elapsed < 1.1) {
    const glow = 1 - smooth((elapsed - 0.55) / 0.37)
    const r = 21 + 3 * Math.sin(t * 3) + flash * 48
    light(ctx, 0, 0, 90 + flash * 98, '#bc92ff', 0.4 * glow)
    light(ctx, 0, 0, r * 1.65, '#fff3fc', (0.72 + flash * 0.2) * glow)
    ctx.save()
    ctx.rotate(t * 0.28)
    twinkle(ctx, 0, 0, r * 1.3, glow)
    ctx.rotate(Math.PI * 0.25)
    twinkle(ctx, 0, 0, r * 0.72, glow * 0.77)
    ctx.restore()
  }
  if (burst > 0) {
    ctx.globalAlpha = 0.6 * (1 - smooth(burst))
    ctx.lineWidth = 1.1
    ctx.strokeStyle = tint
    ctx.beginPath()
    ctx.arc(0, 0, 12 + release * 177, 0, tau)
    ctx.stroke()
    for (let i = 0; i < 5; i++) {
      const a = (i * tau) / 5 + release * 0.5
      const x = Math.cos(a) * 158 * release,
        y = Math.sin(a) * 158 * release
      light(ctx, x, y, 31, spectrum[i], 0.24 * (1 - burst))
      twinkle(ctx, x, y, 6 + 5 * (1 - burst), 0.86 * (1 - burst * 0.66))
    }
    ctx.save()
    ctx.translate(0, 155)
    ctx.scale(1, 0.115)
    light(ctx, 0, 0, 94, tint, 0.26 * smooth(burst * 3))
    ctx.restore()
  }
}

type Props = { eyes: boolean; charm: Charm; busy: boolean; still: boolean }

export default function Reveal({ eyes, charm, busy, still }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const origin = useRef(0)
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!origin.current) origin.current = performance.now()
    const resolved = performance.now()
    let raf = 0
    function frame(now: number) {
      const staticArt = still || reduced.matches
      const elapsed = busy ? 0 : staticArt ? 2.1 : (now - resolved) / 1000
      draw(ctx!, staticArt ? 0.4 : (now - origin.current) / 1000, elapsed, colors[charm])
      if (!staticArt && (busy || elapsed < 2.1)) raf = requestAnimationFrame(frame)
    }
    function refresh() {
      cancelAnimationFrame(raf)
      frame(performance.now())
    }
    reduced.addEventListener('change', refresh)
    refresh()
    return () => {
      cancelAnimationFrame(raf)
      reduced.removeEventListener('change', refresh)
    }
  }, [busy, charm, still])
  return (
    <div className={'dayleaf-reveal' + (still ? ' dlr-still' : '')} aria-hidden="true">
      <canvas ref={canvas} width={800} height={800} />
      {!busy && (
        <div className="dlr-prize">
          <CharmArt eyes={eyes} charm={charm} />
        </div>
      )}
    </div>
  )
}
