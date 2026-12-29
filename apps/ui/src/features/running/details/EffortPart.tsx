import { More } from '../../../components/More'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { elapsed } from '../../../lib/elapsed'
import { effortIn, enough, partKeys, type Part as One, type Usual } from '../effort'
import { Level } from '../Level'
import type { Session } from '../model'
import { Part } from './parts'

/** How complicated a session is, what makes it so, and how that was worked out. */
export function EffortPart({ s, usual }: { s: Session; usual?: Usual }) {
  const { t, fmt } = useI18n()
  const effort = effortIn(s, usual)
  if (!effort)
    return s.reading || s.work ? (
      <Part name={t('running.effort')}>
        <p>{t('running.counting')}</p>
      </Part>
    ) : null
  const { score, level, parts, most, above, of } = effort
  const missing = partKeys.filter((key) => !parts.some((p) => p.key === key))
  function value({ key, value }: One) {
    if (key === 'active') return elapsed(t, value)
    if (key === 'thinking') return t('running.blocks', { count: value })
    return key === 'tokens' ? fmt.compact(value) : fmt.number(value)
  }
  return (
    <Part
      name={t('running.effort')}
      value={
        <>
          <Level level={level} />
          {t(`running.level_${level}`)}
          <small>{t('running.score', { score })}</small>
        </>
      }
    >
      <p>
        {of >= enough ? t('running.above', { above, of }) : t('running.aboveNone')}{' '}
        {most.length > 0 &&
          t('running.mostly', { parts: fmt.list(most.map((key) => t(`running.why_${key}`))) })}
      </p>
      <div className="rnParts">
        {parts.map((p) => (
          <div key={p.key} data-most={most.includes(p.key)}>
            <span>{t(`running.part_${p.key}`)}</span>
            <i>
              <i style={{ width: Math.round(p.share * 100) + '%' }} />
            </i>
            <b>{value(p)}</b>
          </div>
        ))}
        <small>{t('running.usualLine')}</small>
      </div>
      {missing.length > 0 && (
        <small>
          {t('running.missing', {
            client: names[s.client],
            parts: fmt.list(missing.map((key) => t(`running.part_${key}`).toLowerCase())),
          })}
        </small>
      )}
      <More title={t('running.how')}>
        <p>{t('running.howOne')}</p>
        <p>{t('running.howTwo')}</p>
      </More>
    </Part>
  )
}
