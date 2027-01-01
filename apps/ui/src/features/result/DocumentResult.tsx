import { maxOwnSkills, type AgentDocuments } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { ArrowRight, FileText } from 'lucide-react'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import { untested } from '../../lib/evaluation'
import { exampleCommand } from '../../lib/skills'
import type { ResultProps } from './LearnResult'

/** Why a reading gave no draft. */
function reason(
  last: NonNullable<AgentDocuments['last']>,
  auto: boolean,
  t: Translator,
  topic?: string,
) {
  if (!last.files) return { title: t('result.emptyTitle'), body: t('result.emptyBody') }
  if (topic && !last.skipped)
    return { title: t('result.plainTitle'), body: t('result.plainTopic', { topic }) }
  if (!last.changed)
    return { title: t('result.sameTitle'), body: t('result.sameBody', { count: last.files }) }
  if (last.left && auto)
    return {
      title: t('grow.limitTitle'),
      body: t('grow.left', { count: last.left, most: maxOwnSkills }),
    }
  if (last.left) return { title: t('result.fullTitle'), body: t('result.fullBody') }
  if (last.plain === last.changed)
    return { title: t('result.plainTitle'), body: t('result.plainBody'), sample: true }
  return { title: t('result.knownTitle'), body: t('result.knownBody') }
}

export function DocumentResult({ a, outcome, close, open }: ResultProps) {
  const { t } = useI18n()
  const d = a.documents
  if (!d?.last) return null
  const { last, drafts } = d
  const auto = !!a.grow?.documents
  const waiting = untested(a).length
  const fresh = drafts.slice(0, last.drafts)
  const why = fresh.length ? undefined : reason(last, auto, t, outcome.topic)
  const notes = [
    last.left && !auto && t('result.left', { count: last.left }),
    last.skipped && t('result.skipped', { count: last.skipped }),
    last.removed && t('result.removed', { count: last.removed }),
  ].filter(Boolean)
  return (
    <Modal title={why?.title ?? t('result.readyTitle', { count: fresh.length })} close={close}>
      {why ? (
        <>
          <p>{why.body}</p>
          {why.sample && (
            <pre className="codeText">{t('result.plainExample', { command: exampleCommand(a) })}</pre>
          )}
        </>
      ) : (
        <ul className="rowList">
          {fresh.map((s) => (
            <li className="row" key={s.name}>
              <span className="tile">
                <FileText />
              </span>
              <span className="col">
                <b>{s.description}</b>
                <small>{s.file}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!why && <p>{t(auto ? 'result.readyAuto' : 'result.readyBody')}</p>}
      {why && !auto && !!waiting && <p>{t('result.waiting', { count: waiting })}</p>}
      {!!notes.length && <small>{notes.join(' ')}</small>}
      <div className="formEnd">
        <button className="btn" onClick={close}>
          {t('common.close')}
        </button>
        <button className="btn primary" onClick={() => open('documents')}>
          {t(
            auto && drafts.length
              ? 'result.progress'
              : waiting
                ? 'result.review'
                : last.files
                  ? 'result.chooseFile'
                  : 'result.openDocuments',
          )}{' '}
          <ArrowRight />
        </button>
      </div>
    </Modal>
  )
}
