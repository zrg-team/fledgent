import type { View } from '@fledgent/contracts'
import { ArrowRight } from 'lucide-react'
import { Modal } from '../../components/Modal'
import { Readiness } from '../../components/Readiness'
import { useI18n } from '../../i18n/I18nProvider'
import { total } from '../../lib/agent'
import { exampleCommand, habits } from '../../lib/skills'
import type { ResultProps } from './LearnResult'

export function SessionResult({ a, close, open }: ResultProps) {
  const { t } = useI18n()
  if (a.trial?.mode === 'sleep')
    return (
      <Modal title={t('result.draftTitle')} close={close}>
        <p>{t('result.draftBody', { count: a.trial.train.length + a.trial.validation.length })}</p>
        {a.trial.state === 'waiting' && <p>{t(a.trial.auto ? 'grow.draftNext' : 'result.draftNext')}</p>}
        <div className="formEnd">
          <button className="btn" onClick={close}>
            {t('common.close')}
          </button>
          <button className="btn primary" onClick={() => open('studio')}>
            {t('result.openDraft')} <ArrowRight />
          </button>
        </div>
      </Modal>
    )
  const some = total(a) > 0
  return (
    <Modal title={t(some ? 'result.fewTitle' : 'result.noSessionsTitle')} close={close}>
      {some ? (
        <Missing a={a} />
      ) : (
        <>
          <p>{t('result.noSessionsBody')}</p>
          <code className="codeText">{a.root}</code>
        </>
      )}
      <div className="formEnd">
        <small>{t('result.documentsHint')}</small>
        <button className="btn" onClick={() => open('documents')}>
          {t('result.openDocuments')}
        </button>
      </div>
    </Modal>
  )
}

/** Which sessions could not be used, and what to ask for next time. */
function Missing({ a }: { a: View }) {
  const { t, fmt } = useI18n()
  const { gaps, limited } = a.scan
  const { commands } = habits(a)
  const why = (
    [
      ['result.whyQuiet', gaps?.quiet],
      ['result.whyUnproven', gaps?.unproven],
      ['result.whyUnmatched', gaps?.unmatched],
      ['result.whyLimited', limited],
    ] as const
  ).filter(([, count]) => count)
  return (
    <>
      <section>
        <Readiness a={a} />
        <p>{t('common.examplesHint')}</p>
      </section>
      <section>
        <h3>{t('result.howTitle')}</h3>
        <p>{t('result.howBody')}</p>
        <blockquote>{t('result.howExample')}</blockquote>
        <p>{t('result.howPass', { command: exampleCommand(a) })}</p>
      </section>
      {!!why.length && (
        <section>
          <h3>{t('result.whyTitle')}</h3>
          <ul className="rowList">
            {why.map(([key, count]) => (
              <li className="row" key={key}>
                <span>{t(key)}</span>
                <b className="num">{fmt.number(count!)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!commands.length && (
        <section>
          <h3>{t('result.commands')}</h3>
          <div className="refList">
            {commands.slice(0, 6).map((c) => (
              <code key={c.id}>{c.command}</code>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
