import { translateText } from '@fledgent/i18n'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { effortOf, improvedIn, waitsIn } from './model'
import { TidyBar } from './TidyBar'
import { useTidy } from './useTidy'

/** How it goes with the memories of a project that get better by themselves. */
export function TidyState({
  id,
  open,
}: {
  id: string
  /** Shows what waits for the user, and what was made. */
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
    { own, at, fresh, missed } = effortOf(places, false),
    waiting = waitsIn(value).length,
    done = improvedIn(value)
  const running = run?.place === id && t('tidy.run', { client: names[run.client] })
  const last = at && [
    t('tidy.last', { time: fmt.time(at) }),
    missed ? t('tidy.missed', { count: missed }) : '',
    fresh ? t('tidy.fresh', { count: fresh }) : missed ? '' : t('tidy.freshNone'),
  ]
  // A first look that did not work has nothing to say but why.
  const first = !problem && t(run ? 'tidy.autoNext' : 'tidy.autoSoon')
  const state = !own ? t('tidy.few') : last ? last.filter(Boolean).join(' · ') : first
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
      {waiting > 0 && (
        <button className="link" data-asks onClick={open}>
          {t('tidy.asks', { count: waiting })}
        </button>
      )}
      {done > 0 && (
        <button className="link" onClick={open}>
          {t('tidy.did', { count: done })}
        </button>
      )}
    </>
  )
}
