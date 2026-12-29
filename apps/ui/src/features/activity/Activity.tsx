import type { View } from '@fledgent/contracts'
import { BookOpen, ChevronRight } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { Chip } from '../../components/Chip'
import { Fact, PageBar } from '../../components/PageBar'
import { ToolButton } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { dayOf, daysAgo } from '../../lib/dates'
import { eventDetail } from './eventDetail'
import { aboutKind } from './kinds'

type Entry = View['events'][number] & { made: boolean }
/** An agent keeps this many entries, see `event()` in packages/core. */
const kept = 120

/** All entries by their day, the newest first. `made` marks those that led to a new version. */
function byDay(events: View['events']) {
  const days = new Map<string, Entry[]>()
  events.forEach((e, i) => {
    const day = dayOf(e.at),
      entry = { ...e, made: e.rev > (events[i + 1]?.rev ?? e.rev) }
    days.set(day, [...(days.get(day) ?? []), entry])
  })
  return [...days]
}

/** What has changed in this agent, and when. An entry leads to the page that shows it. */
export function Activity({ ctx }: { ctx: Ctx }) {
  const { t, fmt } = useI18n()
  const { a, go } = ctx
  const today = dayOf(Date.now()),
    yesterday = dayOf(daysAgo(1))
  return (
    <>
      <PageBar
        facts={
          <>
            <Fact>{t('common.profileVersion', { rev: a.rev })}</Fact>
            <Fact>{t('activity.count', { count: a.events.length })}</Fact>
          </>
        }
      >
        <ToolButton icon={BookOpen} name={t('activity.viewCurrent')} onClick={() => go('library')} />
      </PageBar>
      <div className="log">
        {byDay(a.events).map(([day, entries]) => (
          <section key={day}>
            <h2>
              {day === today
                ? t('activity.today')
                : day === yesterday
                  ? t('activity.yesterday')
                  : fmt.day(day)}
              <small>{t('activity.count', { count: entries.length })}</small>
            </h2>
            <ol>
              {entries.map((e, i) => (
                <li key={i}>
                  <time dateTime={new Date(e.at).toISOString()}>{fmt.clock(e.at)}</time>
                  <Row e={e} ctx={ctx} />
                </li>
              ))}
            </ol>
          </section>
        ))}
        {a.events.length >= kept && <small>{t('activity.latest', { count: kept })}</small>}
      </div>
    </>
  )
}

function Row({ e, ctx }: { e: Entry; ctx: Ctx }) {
  const { t, fmt } = useI18n()
  const { icon: Icon, page } = aboutKind(e.kind)
  const detail = eventDetail(e, t, fmt, ctx.a)
  const inside = (
    <>
      <span className="tile">
        <Icon />
      </span>
      <span>
        <b>{t.maybe('activity.event_' + e.kind) ?? e.kind}</b>
        {detail && <small>{detail}</small>}
      </span>
      {e.made && <Chip>v{e.rev}</Chip>}
    </>
  )
  if (!page) return <div className="logRow">{inside}</div>
  return (
    <button className="logRow" onClick={() => ctx.go(page)}>
      {inside}
      <ChevronRight />
    </button>
  )
}
