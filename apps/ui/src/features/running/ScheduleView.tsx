import { languages } from '@fledgent/i18n'
import { useMemo } from 'react'
import { CopyLine } from '../../components/CopyLine'
import { useI18n } from '../../i18n/I18nProvider'
import { elapsed } from '../../lib/elapsed'
import { useMoment } from '../../lib/useSecond'
import { Part } from './details/parts'
import type { Task } from './model'
import { scheduleOf } from './schedule'

function Countdown({ at }: { at: number }) {
  const { t } = useI18n()
  return <span>{useMoment((now) => t('running.inTime', { time: elapsed(t, at - now) }))}</span>
}

/** Only the countdown ticks every second. Revisit the rule on minute boundaries
 * and when the client's exact first call passes between two of them. */
export function ScheduleView({ task, copy }: { task: Task; copy?: (text: string) => void }) {
  const { t, fmt, locale } = useI18n()
  const { detail, until, schedule, since } = task
  const first = schedule?.first ?? until
  const now = useMoment((time) => Math.max(time - (time % 60000), first && first <= time ? first : 0))
  const { calls, rate, once, estimated } = useMemo(
    () => scheduleOf({ detail, until, schedule, since }, now),
    [detail, until, schedule, since, now],
  )
  const next = calls[0]
  // A 24-hour clock keeps the map's time sequence short, even across noon.
  const shortClock = useMemo(
    () =>
      new Intl.DateTimeFormat(languages[locale].tag, {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }),
    [locale],
  )
  const when = (at: number, compact = false) => {
    const today = new Date(at).toDateString() === new Date(now).toDateString()
    if (compact && at % 60000 === 0 && (today || (at !== next && at - next < 86400000)))
      return shortClock.format(at)
    if (!compact && at % 60000 === 0) return today ? fmt.clock(at) : fmt.time(at)
    const { tag, dateTime } = languages[locale]
    return new Date(at).toLocaleString(tag, {
      ...(today ? { hour: dateTime.hour, minute: dateTime.minute } : dateTime),
      hourCycle: compact ? 'h23' : undefined,
      second: at % 60000 ? '2-digit' : undefined,
    })
  }
  const count = rate?.daily
    ? 'running.callsDaily'
    : rate?.weekdays
      ? 'running.callsWeekday'
      : 'running.callsPerDay'
  const summary = once
    ? t('running.once')
    : rate
      ? [
          rate.interval && t('running.every', { duration: fmt.duration(rate.interval * 60) }),
          t(!copy && rate.daily ? 'running.callsShort' : count, { count: rate.count }),
        ]
          .filter(Boolean)
          .join(' · ')
      : detail
  const later = calls.slice(1).map((at) => (
    <time key={at} dateTime={new Date(at).toISOString()}>
      {when(at, !copy)}
    </time>
  ))
  const label = next
    ? t(estimated ? 'running.nextEstimate' : 'running.nextCall', { time: when(next) })
    : t('running.nextUnknown')
  if (!copy) {
    return (
      <span className="rnSchedule">
        <span className="rnTimes">
          {next ? (
            <time dateTime={new Date(next).toISOString()} aria-label={label}>
              {t(estimated ? 'running.nextApprox' : 'running.nextShort', { time: when(next, true) })}
            </time>
          ) : (
            label
          )}
          {!!later.length && (
            <span className="rnFollowing" role="group" aria-label={t('running.following')}>
              {later}
            </span>
          )}
        </span>
        <small className="rnRate">
          {summary && <span>{summary}</span>}
          {!!next && <Countdown at={next} />}
        </small>
      </span>
    )
  }
  const rule = schedule?.cron ?? (rate ? detail : null)
  return (
    <>
      <Part name={t('running.schedule')} value={Intl.DateTimeFormat().resolvedOptions().timeZone}>
        <span className="rnSchedule">
          {next ? (
            <time dateTime={new Date(next).toISOString()}>
              <strong>{label}</strong>
              <Countdown at={next} />
            </time>
          ) : (
            label
          )}
          {summary && <small>{summary}</small>}
        </span>
        {!!later.length && (
          <span className="rnFollowing">
            <small>{t('running.following')}</small>
            {later}
          </span>
        )}
      </Part>
      {rule && (
        <Part name={t('running.cronRule')}>
          <CopyLine text={rule} copy={copy} />
        </Part>
      )}
    </>
  )
}
