import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { AgentPage, Ctx } from '../../app/context'
import { Brand } from '../../components/Brand'
import { useI18n } from '../../i18n/I18nProvider'
import { above } from '../../lib/above'
import { setups } from './store'

/** What is shown, and on which page. */
const stops = [
  { id: 'home', page: 'home', at: '.overviewSwitch', scene: 'wave' },
  { id: 'sessions', page: 'agentTerminals', at: '#agentTab-agentTerminals', scene: 'working' },
  { id: 'results', page: 'results', at: '#agentTab-results', scene: 'searching' },
  { id: 'memory', page: 'memory', at: '#agentTab-memory', scene: 'learning' },
  { id: 'auto', page: 'home', at: '.autoButton', scene: 'sleep' },
  { id: 'run', page: 'home', at: '.runButton', scene: 'launch' },
] as const satisfies { id: string; page: AgentPage; at: string; scene: string }[]

const room = 14,
  edge = 6
const set = (el: HTMLElement, name: string, value: number) => {
  const px = Math.round(value) + 'px'
  if (el.style.getPropertyValue(name) !== px) el.style.setProperty(name, px)
}

/**
 * A walk through the pages of a project. The pages behind it are the real ones and can be used.
 * It is drawn only while it goes on.
 */
export function Tour({ ctx, page }: { ctx: Ctx; page: string }) {
  const { t } = useI18n()
  const [at, go] = useState(0)
  const ring = useRef<HTMLDivElement>(null),
    card = useRef<HTMLDivElement>(null)
  const stop = stops[at]!,
    last = at === stops.length - 1
  const leave = () => setups.tour('')
  useEffect(() => ctx.go(stop.page), [at])
  // Whoever leaves the project has seen enough.
  const started = useRef(false)
  useEffect(() => {
    if (page === stop.page) started.current = true
    else if (started.current && page === 'projects') leave()
  }, [page])
  useLayoutEffect(() => {
    let frame = 0
    // What it points at can glide or be drawn a moment later, so it is looked up again.
    const place = () => {
      frame = requestAnimationFrame(place)
      const target = document.querySelector(stop.at)?.getBoundingClientRect(),
        r = ring.current,
        c = card.current
      if (!target || !r || !c) return
      const w = c.offsetWidth,
        h = c.offsetHeight
      const below = target.bottom + room + h < innerHeight - 8,
        // The project has something on both of its sides, so the card goes below it when it can.
        beside = !below && target.height > 80 && target.right + room + w < innerWidth - 8
      const x = beside ? target.right + room : target.left + target.width / 2 - w / 2,
        y = beside
          ? target.top + target.height / 2 - h / 2
          : below
            ? target.bottom + room
            : target.top - room - h
      set(r, 'left', target.left - edge)
      set(r, 'top', target.top - edge)
      set(r, 'width', target.width + 2 * edge)
      set(r, 'height', target.height + 2 * edge)
      set(c, 'left', Math.max(10, Math.min(innerWidth - w - 10, x)))
      set(c, 'top', Math.max(10, Math.min(innerHeight - h - 10, y)))
      r.dataset.on = c.dataset.on = 'true'
    }
    place()
    card.current?.querySelector<HTMLElement>('.btn.primary')?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        leave()
      } else if (!card.current?.contains(document.activeElement)) return
      else if (e.key === 'ArrowRight' && !last) go(at + 1)
      else if (e.key === 'ArrowLeft' && at > 0) go(at - 1)
    }
    window.addEventListener('keydown', key, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', key, true)
    }
  }, [at])
  return createPortal(
    <>
      <div className="suRing" ref={ring} aria-hidden="true" />
      <div className="suTour" ref={card} role="dialog" aria-label={t('setup.tourLabel')}>
        <Brand scene={stop.scene} />
        <div aria-live="polite">
          <h2>{t(`setup.tour_${stop.id}`)}</h2>
          <p>{t(`setup.tourText_${stop.id}`)}</p>
        </div>
        <footer>
          <span className="suDots" aria-label={t('setup.askAt', { at: at + 1, total: stops.length })}>
            {stops.map((s, i) => (
              <i key={s.id} data-on={i === at || undefined} />
            ))}
          </span>
          {at > 0 && (
            <button
              className="iconBtn small"
              aria-label={t('setup.back')}
              data-tip={t('setup.back')}
              onClick={() => go(at - 1)}
            >
              <ArrowLeft />
            </button>
          )}
          <button className="btn small ghost" onClick={leave}>
            {t(last ? 'setup.tourEnd' : 'setup.tourSkip')}
          </button>
          <button
            className="btn small primary"
            onClick={() => {
              if (!last) return go(at + 1)
              leave()
              ctx.run(ctx.a.id)
            }}
          >
            {t(last ? 'setup.tourStart' : 'setup.tourNext')}
            {!last && <ArrowRight />}
          </button>
        </footer>
      </div>
    </>,
    above(),
  )
}
