import type { AgentIcon } from '@fledgent/contracts'
import { ChevronRight, RotateCw, X } from 'lucide-react'
import { memo } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { dateText } from '../../lib/dateText'
import { ProjectName } from './Facts'
import { MemberMark } from './MemberMark'
import type { Done } from './list'
import type { Acts } from './useActs'
import { useNear } from './useNear'

/** Finished sessions keep the live row's layout with a fixed timestamp and a single-line title. */
export const OverRow = memo(function OverRow({
  d,
  project,
  color,
  icon,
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
  /** The color of its project. */
  color?: string
  icon?: AgentIcon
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
  const session = d.x ?? d.s
  const who = session?.memberName
  const by = who ? who + ' · ' + names[d.client] : !project && names[d.client]
  const detail = !inner && (asked ?? (d.branch !== 'main' ? d.branch : undefined))
  const below = [by, bad, detail].filter(Boolean).join(' · ')
  const time = dateText(locale, far ? 'date' : 'time', d.at)
  const [near, comes] = useNear()
  return (
    <div className="slEntry" data-inner={inner}>
      <div className="slLine" {...comes}>
        <button
          className="slRow slOver"
          data-mood={d.mood}
          aria-current={current || undefined}
          onClick={() => show(d)}
        >
          {session?.member && (
            <span className="slWho" aria-hidden="true">
              <MemberMark session={session} icon={icon} />
            </span>
          )}
          <span>
            <span className="slTop">
              <b title={title + ' · ' + names[d.client]}>{main}</b>
              <time>{time}</time>
            </span>
            <span className="slBelow" data-same={same > 0 ? same + 1 : undefined}>
              {project && <ProjectName name={project} color={color} />}
              {below && (
                <span className="slSaid cut" data-mood={d.mood} title={below}>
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
            aria-label={t(open ? 'terminals.sameLess' : d.x?.run?.question ? 'terminals.teamAnswers' : 'terminals.same', { count: same })}
            data-tip={t(open ? 'terminals.sameLess' : d.x?.run?.question ? 'terminals.teamAnswers' : 'terminals.same', { count: same })}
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
