import { translateText } from '@fledgent/i18n'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { countOf, effortOf } from './model'
import { TidyBar } from './TidyBar'
import { useTidy } from './useTidy'

/** How it goes with the memories of a project that get better by themselves. */
export function TidyState({
  id,
  open,
}: {
  id: string
  /** Shows the suggestions, and what was done. */
  open: () => void
}) {
  const { t, fmt } = useI18n()
  const { value, problem: unread } = useTidy(id)
  if (!value)
    return unread ? (
      <small className="autoProblem">{translateText(unread, t)}</small>
    ) : (
      <small>{t('common.reading')}</small>
    )
  const { run, problem, places } = value,
    { own, at, fresh } = effortOf(places, false),
    waiting = countOf(value),
    done = places.flatMap((p) => p.done).filter((d) => d.auto).length
  const running = run?.place === id && t('tidy.run', { client: names[run.client] })
  const last = at && [
    t('tidy.last', { time: fmt.time(at) }),
    fresh ? t('tidy.fresh', { count: fresh }) : t('tidy.freshNone'),
  ]
  // A first look that did not work has nothing to say but why.
  const first = !problem && t(run ? 'tidy.autoNext' : 'tidy.autoSoon')
  const state = !own ? t('tidy.few') : last ? last.join(' · ') : first
  return (
    <>
      {running ? (
        <div className="testProgress">
          <b role="status">{running}</b>
          <TidyBar run={run} label={running} />
        </div>
      ) : (
        state && <small>{state}</small>
      )}
      {problem && !running && (
        <small className="autoProblem">
          {t('tidy.autoProblem', { problem: translateText(problem, t) })}
        </small>
      )}
      {waiting + done > 0 && (
        <button className="link" data-asks={waiting > 0 || undefined} onClick={open}>
          {waiting ? t('tidy.reviewTip', { count: waiting }) : t('tidy.did', { count: done })}
        </button>
      )}
    </>
  )
}
