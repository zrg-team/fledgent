import type { Memory } from '@fledgent/contracts'
import { Clock3, Sparkles, TriangleAlert, UsersRound } from 'lucide-react'
import { memo, type CSSProperties } from 'react'
import { Marked } from '../../components/Marked'
import { useI18n } from '../../i18n/I18nProvider'
import { namesOf } from '../../lib/clients'
import { kindIcons } from './kinds'
import { KnownBy } from './KnownBy'
import { goesOn, isLost, later, lostTip } from './model'

/** One memory in two lines. All rows are equally high, so that long lists scroll without a jump. */
export const MemoryRow = memo(function MemoryRow({
  memory: m,
  text = m.text,
  place,
  color,
  who,
  words,
  chosen,
  added,
  better,
  open,
}: {
  memory: Memory
  /** The part that was found. */
  text?: string
  /** The name of its project, where those of several stand together. */
  place?: string
  /** That of its dot on the graph. */
  color?: string
  /** Says which agents know it. */
  who: boolean
  /** What was looked for. The list stays the same object while nothing else is. */
  words: string[]
  chosen: boolean
  /** The user has added it just now. */
  added: boolean
  /** When Fledgent has improved it, if that was lately. */
  better?: number
  open: (id: string) => void
}) {
  const { t, fmt } = useI18n()
  const Icon = kindIcons[m.kind]
  const about =
    goesOn(m.title, text) || (m.mine ? t('memory.mine') : place ? '' : t(`memory.kind_${m.kind}`))
  const waits = m.waits && t('memory.waits', { client: fmt.list(namesOf(later(m.clients))) })
  return (
    <button
      className="memRow"
      data-id={m.id}
      data-added={added || undefined}
      aria-current={chosen || undefined}
      style={color ? ({ '--k': color } as CSSProperties) : undefined}
      onClick={() => open(m.id)}
    >
      <span className="tile memDyed" data-tip={t(`memory.kind_${m.kind}`)}>
        <Icon />
      </span>
      <b className="cut">
        <Marked text={m.title} words={words} />
      </b>
      <span className="memEnd">
        {isLost(m) ? (
          <TriangleAlert data-ask aria-label={t('memory.lost')} data-tip={lostTip(t, fmt, m.clients)} />
        ) : waits ? (
          <Clock3 aria-label={waits} data-tip={waits} />
        ) : (
          m.by && (
            <UsersRound
              aria-label={t('memory.how_helper', { name: m.by })}
              data-tip={t('memory.how_helper', { name: m.by })}
            />
          )
        )}
        {better !== undefined && (
          <Sparkles
            data-better
            aria-label={t('tidy.done')}
            data-tip={t('tidy.improvedAt', { time: fmt.time(better) })}
          />
        )}
        <time dateTime={new Date(m.at).toISOString()}>{fmt.moment(m.at)}</time>
      </span>
      <small className="cut">
        {place && <span className={about ? 'isFirst' : undefined}>{place}</span>}
        <Marked text={about} words={words} />
      </small>
      {who && <KnownBy of={m.clients} />}
    </button>
  )
})
