import { clients } from '@fledgent/contracts'
import { ChevronRight, RotateCw, X } from 'lucide-react'
import { memo } from 'react'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { dateText } from '../../lib/dateText'
import { AgentAvatar } from '../agents/AgentAvatars'
import { Project } from './Facts'
import type { Done } from './list'
import type { Acts } from './useActs'
import { useNear } from './useNear'

/** A session that is over. It is lower than one that goes on, and has no light. */
export const OverRow = memo(function OverRow({
  d,
  project,
  current,
  same,
  open,
  inner,
  far,
  show,
  toggle,
  acts,
}: {
  d: Done
  /** Named only where the list has several projects. */
  project?: string
  current: boolean
  /** So many more of this day have the same title. */
  same: number
  open: boolean
  /** It is one of those. */
  inner: boolean
  /** Its part of the list is a whole month. */
  far: boolean
  show: (d: Done) => void
  toggle: (name: string) => void
  acts: Acts
}) {
  const { t, locale } = useI18n()
  const title = d.title ?? d.prompt ?? t('running.untitled')
  const asked = d.prompt && d.prompt !== title ? d.prompt : undefined
  const bad = d.mood !== 'ended' && t(`terminals.mood_${d.mood}`)
  const main = inner ? (asked ?? d.branch ?? title) : title
  const about = [bad, !inner && (asked ?? (d.branch !== 'main' ? d.branch : undefined))]
  const time = dateText(locale, far ? 'date' : 'time', d.at)
  const [near, comes] = useNear()
  const below = about.filter(Boolean).join(' · ')
  return (
    <div className="slEntry" data-inner={inner}>
      <div className="slLine" {...comes}>
        <button
          className="slRow slOver"
          data-mood={d.mood}
          aria-current={current || undefined}
          onClick={() => show(d)}
        >
          {project ? (
            <span className="slWho" data-small aria-hidden="true">
              <AgentAvatar id={d.agent ?? ''} />
            </span>
          ) : (
            <span className="slWho" data-small aria-hidden="true">
              <Logo index={clients.indexOf(d.client)} />
            </span>
          )}
          <span>
            <span className="slTop" data-same={same > 0}>
              <b title={title}>{main}</b>
            </span>
            <span className="slBelow">
              <time>{time}</time>
              {project && <Project client={d.client} name={project} />}
              {below && (
                <span className="slSaid" data-mood={d.mood}>
                  {below}
                </span>
              )}
            </span>
          </span>
        </button>
        {near && (
          <span className="slActs">
            <button
              className="iconBtn small"
              data-tip={t('terminals.resume')}
              aria-label={t('terminals.resume') + ': ' + title}
              onClick={() =>
                d.s ? acts.bring({ client: d.client, key: d.s.key, title, dir: d.s.dir }) : show(d)
              }
            >
              <RotateCw />
            </button>
            {d.x && (
              <button
                className="iconBtn small"
                data-tip={t('terminals.remove')}
                aria-label={t('terminals.remove') + ': ' + title}
                onClick={() => acts.forget(d.x!.id)}
              >
                <X />
              </button>
            )}
          </span>
        )}
        {same > 0 && (
          <button
            className="slSame"
            aria-expanded={open}
            aria-label={t(open ? 'terminals.sameLess' : 'terminals.same', { count: same })}
            data-tip={t(open ? 'terminals.sameLess' : 'terminals.same', { count: same })}
            onClick={() => toggle('same:' + d.key)}
          >
            {same + 1}
            <ChevronRight />
          </button>
        )}
      </div>
    </div>
  )
})
