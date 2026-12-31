import { useI18n } from '../../../i18n/I18nProvider'
import { freshOf } from '../effort'
import type { Session } from '../model'
import { Part } from './parts'

/** What it has used of the plan so far, and how full its context is. */
export function Used({ s }: { s: Session }) {
  const { t, fmt } = useI18n()
  if (!s.work) return null
  const { fresh, written, read, out, thought, helped, usd } = s.work
  const all = freshOf(s.work)
  const thinking = Math.min(thought ?? 0, out)
  const parts = [
    { key: 'input', value: fresh + written },
    { key: 'thinking', value: thinking },
    { key: 'answers', value: out - thinking },
  ] as const
  const full = s.window ? s.context / s.window : undefined
  return (
    <Part
      name={t('running.used')}
      value={
        <>
          {t('running.contextShort', { tokens: fmt.compact(all) })}
          {usd !== null && <small>{t('running.worth', { usd: fmt.usd(usd) })}</small>}
        </>
      }
    >
      {all > 0 && (
        <div className="rnSplit" aria-hidden="true">
          {parts.map((p) => (
            <i key={p.key} data-key={p.key} style={{ flexGrow: p.value }} />
          ))}
        </div>
      )}
      <dl className="factRows rnKeys">
        {parts.map(
          (p) =>
            p.value > 0 && (
              <div key={p.key}>
                <dt>
                  <i data-key={p.key} />
                  {t(`running.used_${p.key}`)}
                </dt>
                <dd>{fmt.compact(p.value)}</dd>
              </div>
            ),
        )}
        {helped > 0 && (
          <div>
            <dt>{t('running.used_helped')}</dt>
            <dd>{fmt.compact(helped)}</dd>
          </div>
        )}
        <div>
          <dt>{t('running.used_read')}</dt>
          <dd>{fmt.compact(read)}</dd>
        </div>
        <div>
          <dt>{t('running.context')}</dt>
          <dd>
            {fmt.compact(s.context)}
            {s.window && ' / ' + fmt.compact(s.window)}
            {full !== undefined && ' · ' + fmt.percent(full)}
          </dd>
        </div>
      </dl>
    </Part>
  )
}
