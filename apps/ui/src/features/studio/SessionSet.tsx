import type { Trial } from '@fledgent/contracts'
import { ArrowRight } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'

/** The sessions a draft is made from, and beside them the ones held back to test it. */
export function SessionSet({ trial: { train, validation, examples } }: { trial: Trial }) {
  const { t } = useI18n()
  const groups = [
    [t('common.trainSessions', { count: train.length }), t('studio.trainHint'), train],
    [t('studio.checkCount', { count: validation.length }), t('studio.holdoutHint'), validation],
  ] as const
  return (
    <div className="sessionSet">
      {groups.map(([title, about, ids]) => (
        <section key={title}>
          <h3>{title}</h3>
          <small>{about}</small>
          <ul className="rowList">
            {ids.map((id) => {
              const example = examples.find((x) => x.id === id)
              return (
                <li className="row" key={id} title={id}>
                  <span>{example?.intent ?? id}</span>
                  {example && (
                    <>
                      <ArrowRight aria-hidden="true" />
                      <code>{example.expected}</code>
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
