import { useEffect, useRef } from 'react'
import { calm } from './calm'
import { listen, middle, node, type Tone } from './effects'

export type Link = 'good' | 'ask' | 'off'
type Dot = {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  age: number
  life: number
  tone: Tone
}
type Going = {
  from: Element
  to: Element
  tone: Tone
  began: number
  count: number
}

/**
 * The canvas behind the setup: pixels that rise, the lines between the project and its clients, and all
 * that flies without words. It reads where things are on every picture, so the lines hold on to them.
 */
export function Sky({
  links,
  still: resting,
}: {
  links: Readonly<Record<string, Link>>
  /** Nobody has moved for a while, so it stands still, too. */
  still: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    now = useRef(links),
    rest = useRef(resting)
  now.current = links
  const still = useRef<() => void>(undefined),
    wake = useRef<() => void>(undefined)
  useEffect(() => {
    const el = canvas.current!,
      g = el.getContext('2d')!,
      quiet = calm()
    let frame = 0,
      last = 0,
      dots: Dot[] = [],
      going: Going[] = []
    const rising = Array.from({ length: 34 }, () => ({
      x: Math.random(),
      y: Math.random(),
      size: 2 + Math.floor(Math.random() * 3) * 1.5,
      speed: 0.008 + Math.random() * 0.02,
      light: 0.08 + Math.random() * 0.22,
    }))
    const colors = () => {
      const s = getComputedStyle(el)
      const of = (name: string) => s.getPropertyValue(name).trim()
      return { good: of('--accent'), ask: of('--caution'), off: of('--line') }
    }
    listen((e) => {
      if ('burst' in e) {
        const box = el.getBoundingClientRect()
        for (let i = 0; i < e.burst.count; i++) {
          const way = Math.random() * Math.PI * 2,
            speed = 60 + Math.random() * 190
          dots.push({
            ...{
              x: e.burst.x - box.left,
              y: e.burst.y - box.top,
              tone: e.burst.tone,
              age: 0,
            },
            ...{ vx: Math.cos(way) * speed, vy: Math.sin(way) * speed - 60 },
            ...{
              size: 3 + Math.floor(Math.random() * 3) * 1.5,
              life: 0.5 + Math.random() * 0.6,
            },
          })
        }
      } else going.push({ ...e.run, began: performance.now() })
      wake.current?.()
    })
    /** The way from a client down to the project, as a curve that leaves and arrives upright. */
    const way = (a: { x: number; y: number }, b: { x: number; y: number }) => (p: number) => {
      const q = 1 - p,
        c = (b.y - a.y) * 0.62
      return {
        x: q ** 3 * a.x + 3 * q * q * p * a.x + 3 * q * p * p * b.x + p ** 3 * b.x,
        y: q ** 3 * a.y + 3 * q * q * p * (a.y + c) + 3 * q * p * p * (b.y - c) + p ** 3 * b.y,
      }
    }
    function picture(at: number) {
      // While nothing flies, half of the pictures are enough.
      if (!quiet && !dots.length && !going.length && at - last < 28) {
        frame = requestAnimationFrame(picture)
        return
      }
      const step = Math.min(0.05, (at - last) / 1000)
      last = at
      const box = el.getBoundingClientRect(),
        ratio = Math.min(2, devicePixelRatio)
      const w = Math.round(box.width * ratio),
        h = Math.round(box.height * ratio)
      if (el.width !== w || el.height !== h) {
        el.width = w
        el.height = h
      }
      g.setTransform(ratio, 0, 0, ratio, 0, 0)
      g.clearRect(0, 0, box.width, box.height)
      const color = colors()
      const here = (p: { x: number; y: number }) => ({
        x: p.x - box.left,
        y: p.y - box.top,
      })
      const square = (x: number, y: number, size: number) =>
        g.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size)
      g.fillStyle = color.good
      for (const p of rising) {
        if (!quiet) p.y -= p.speed * step
        if (p.y < -0.02) p.y = 1.02
        g.globalAlpha = p.light * Math.min(1, p.y * 3)
        square(p.x * box.width, p.y * box.height, p.size)
      }
      const core = node('core')
      if (core) {
        const r = core.getBoundingClientRect(),
          end = here({ x: r.left + r.width / 2, y: r.top + 4 })
        const links: Record<string, Link> = { ...now.current, 'future-clients': 'off' }
        for (const [id, link] of Object.entries(links)) {
          const foot = node(id + '-foot')
          if (!foot || !r.width) continue
          const f = foot.getBoundingClientRect()
          const a = here({ x: f.left + f.width / 2, y: f.bottom + 6 })
          if (end.y - a.y < 12) continue
          const along = way(a, end),
            c = (end.y - a.y) * 0.62
          g.beginPath()
          g.moveTo(a.x, a.y)
          g.bezierCurveTo(a.x, a.y + c, end.x, end.y - c, end.x, end.y)
          g.strokeStyle = color[link]
          g.lineWidth = link === 'good' ? 2.5 : 2
          g.globalAlpha = link === 'good' ? 0.5 : link === 'ask' ? 0.75 : 0.6
          g.setLineDash(link === 'good' ? [] : link === 'ask' ? [7, 7] : [2, 8])
          g.lineDashOffset = link === 'ask' && !quiet ? -at / 55 : 0
          g.stroke()
          g.setLineDash([])
          if (link === 'good' && !quiet) {
            g.fillStyle = color.good
            for (let i = 0; i < 3; i++) {
              const p = (at / 3400 + i / 3) % 1,
                s = along(p)
              g.globalAlpha = Math.sin(p * Math.PI)
              square(s.x, s.y, 5)
            }
          }
        }
      }
      going = going.filter((x) => at - x.began < 900 && x.from.isConnected && x.to.isConnected)
      for (const x of going) {
        const along = way(here(middle(x.from)), here(middle(x.to)))
        g.fillStyle = color[x.tone]
        for (let i = 0; i < x.count; i++) {
          const p = (at - x.began - i * 38) / 560
          if (p < 0 || p > 1) continue
          const s = along(p * p * (3 - 2 * p))
          g.globalAlpha = 1 - i / x.count / 1.4
          square(s.x, s.y, 8 - i * 0.6)
        }
      }
      dots = dots.filter((d) => (d.age += step) < d.life)
      for (const d of dots) {
        d.vy += 340 * step
        d.x += d.vx * step
        d.y += d.vy * step
        g.globalAlpha = 1 - d.age / d.life
        g.fillStyle = color[d.tone]
        square(d.x, d.y, d.size)
      }
      g.globalAlpha = 1
      frame =
        quiet || (rest.current && !dots.length && !going.length) ? 0 : requestAnimationFrame(picture)
    }
    still.current = () => (quiet || !frame) && picture(performance.now())
    wake.current = () => {
      if (!quiet && !frame) frame = requestAnimationFrame(picture)
    }
    frame = requestAnimationFrame(picture)
    const redraw = () => still.current?.()
    const root = el.parentElement
    const size = new ResizeObserver(redraw)
    size.observe(el)
    root?.addEventListener('scroll', redraw, { capture: true, passive: true })
    return () => {
      cancelAnimationFrame(frame)
      size.disconnect()
      root?.removeEventListener('scroll', redraw, true)
      listen()
    }
  }, [])
  useEffect(() => {
    rest.current = resting
    if (!resting) wake.current?.()
  }, [resting])
  // Without motion a picture is drawn when something has changed, and once more when it has settled.
  useEffect(() => {
    still.current?.()
    const timer = setTimeout(() => still.current?.(), 400)
    return () => clearTimeout(timer)
  })
  return <canvas ref={canvas} className="obSky" aria-hidden="true" />
}
