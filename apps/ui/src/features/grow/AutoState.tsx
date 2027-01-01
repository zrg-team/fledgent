import { maxOwnSkills, type View } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { TestProgress } from '../../components/TestProgress'
import { useI18n } from '../../i18n/I18nProvider'
import { outcomeOf, running } from '../../lib/evaluation'
import { demo } from '../../services/api'
import { changes, lastChange } from './changes'
import { testProblem } from './problem'
import { SkillPause } from './SkillWarning'
import { TestNote } from './TestNote'
import type { From } from './useGrow'

const day = 86400000

/** What the agent is doing by itself, and what it changed last. */
export function AutoState({ ctx, from }: { ctx: Ctx; from: From }) {
  const { t, fmt } = useI18n()
  const { a, send } = ctx
  const d = a.documents
  const documents = from === 'documents'
  const run = running(a, from)
  const problem = documents ? d?.error && translateText(d.error, t) : testProblem(a, t)
  const left = documents ? d?.last?.left : 0
  // A failed test of today is tried again a day after it started.
  const next = !documents && a.trial?.auto && problem ? (a.grow?.tested ?? 0) + day : 0
  function now() {
    if (documents)
      return d?.sources.length
        ? t('grow.watching', { count: Object.keys(d.files).length })
        : t('grow.nothing')
    if (next) return t('review.nextTest', { time: fmt.time(next) })
    return t(a.trial?.auto && a.trial.state === 'waiting' ? 'grow.testing' : 'grow.reading')
  }
  return (
    <>
      {!a.awake && !demo ? (
        <small>
          {t('grow.stopped')}{' '}
          <button
            className="autoRestart"
            onClick={() =>
              send({ op: 'grow', ...(documents ? { documents: true } : { sessions: true }) })
            }
          >
            {t('grow.restart')}
          </button>
        </small>
      ) : run ? (
        <TestProgress run={run} />
      ) : (
        <small>{now()}</small>
      )}
      <LastResult a={a} from={from} />
      {documents && <TestNote a={a} as={Line} />}
      <SkillPause ctx={ctx} as={Line} />
      {!!left && <small>{t('grow.left', { count: left, most: maxOwnSkills })}</small>}
      {problem && <small className="autoProblem">{problem}</small>}
    </>
  )
}
export function Line({ children, kind = '' }: { children: ReactNode; kind?: string }) {
  return <small className={kind && 'autoProblem'}>{children}</small>
}

/** The newest of two things: what a test led to, and what the agent changed without one. */
export function LastResult({ a, from }: { a: View; from: From }) {
  const { t, fmt } = useI18n()
  const run = a.evaluation?.[from],
    change = lastChange(a, from)
  const result = run?.ended && run.ended >= (change?.at ?? 0) ? outcomeOf(run, t) : ''
  if (result) return <small>{t('review.last', { time: fmt.time(run!.ended!), result })}</small>
  return change ? (
    <small>
      {t('grow.lastChange', { time: fmt.time(change.at), changes: changes(change.detail, t) })}
    </small>
  ) : null
}
