import type { Memory, MemoryHit, View } from '@fledgent/contracts'
import { Clock3, Sparkles, TriangleAlert, UsersRound } from 'lucide-react'
import { memo, type CSSProperties } from 'react'
import { Marked } from '../../components/Marked'
import { useI18n } from '../../i18n/I18nProvider'
import { namesOf } from '../../lib/clients'
import { fromMark, within } from '../../lib/marks'
import { MemberMemory } from './MemberMemory'
import { kindIcons } from './kinds'
import { goesOn, isLost, later, lostTip, writerOf } from './model'
import { WrittenBy } from './Writer'

/** A search also says what it has found in it, and where. */
export type Shown = Memory & Partial<MemoryHit>

/** One memory in two lines. All rows are equally high, so that long lists scroll without a jump. */
export const MemoryRow = memo(function MemoryRow({
  memory: m,
  project,
  place,
  color,
  who,
  chosen,
  added,
  better,
  times,
  open,
}: {
  memory: Shown
  project?: View
  /** The name of its project, where those of several stand together. */
  place?: string
  /** That of its dot on the graph. */
  color?: string
  /** Says who wrote it. */
  who: boolean
  chosen: boolean
  /** The user has added it just now. */
  added: boolean
  /** When Fledgent has improved it, if that was lately. */
  better?: number
  /** How often it was opened, in the place of the time. Missing where that is not what the list is about. */
  times?: number
  open: (id: string) => void
}) {
  const { t, fmt } = useI18n()
  const Icon = kindIcons[m.kind]
  const text = m.part ?? m.text,
    rest = goesOn(m.title, text)
  const other = m.mine ? t('memory.mine') : place ? '' : t(`memory.kind_${m.kind}`)
  const [about, marks] = fromMark(
    rest || other,
    rest ? within(m.partMarks ?? [], text.length - rest.length) : [],
  )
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
      {m.member ? (
        <MemberMemory id={m.member} project={project} compact />
      ) : (
        <span className="tile memDyed" data-tip={t(`memory.kind_${m.kind}`)}>
          <Icon />
        </span>
      )}
      <b className="cut">
        <Marked text={m.title} marks={m.marks} />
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
        {times === undefined ? (
          <time dateTime={new Date(m.at).toISOString()}>{fmt.moment(m.at)}</time>
        ) : (
          times > 0 && (
            <span className="memTimes" data-tip={t('memoryUse.opened', { count: times })}>
              {t('memoryUse.times', { count: fmt.number(times) })}
            </span>
          )
        )}
      </span>
      <small className="cut">
        {place && <span className={about ? 'isFirst' : undefined}>{place}</span>}
        <Marked text={about} marks={marks} />
      </small>
      {who && <WrittenBy of={writerOf(m)} />}
    </button>
  )
})
