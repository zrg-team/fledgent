import { callsPerTest, maxOwnSkills, ownDraftTests, ownTestLimit } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import type { Ctx } from '../../app/context'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { demo } from '../../services/api'
import { LastResult, Line } from '../grow/AutoState'
import { testProblem } from '../grow/problem'
import { SkillPause } from '../grow/SkillWarning'
import { type From, useGrow } from '../grow/useGrow'

/**
 * The choice to learn from here without questions, with what that takes from the plan. Once it is on,
 * it says how that goes. What is tested right now is in the list of skills.
 */
export function LearnAlone({ ctx, from }: { ctx: Ctx; from: From }) {
  const { t } = useI18n()
  const { on, busy, set } = useGrow(ctx, from)
  return (
    <div className="learnAlone">
      <span>
        <b>{t('grow.check')}</b>
        {!on && (
          <small>
            {from === 'sessions'
              ? t('way.autoSessions', { count: ownTestLimit })
              : t('way.autoDocuments', { count: ownDraftTests, calls: callsPerTest })}
          </small>
        )}
      </span>
      <Toggle
        label={t('grow.check') + ' · ' + t(`grow.${from}`)}
        on={on}
        disabled={busy}
        flip={() => void set(!on)}
      />
      {on && <State ctx={ctx} from={from} />}
    </div>
  )
}

const day = 86400000
function State({ ctx, from }: { ctx: Ctx; from: From }) {
  const { t, fmt } = useI18n()
  const { a, send } = ctx
  const { documents: d, trial } = a,
    documents = from === 'documents'
  const files = Object.keys(d?.files ?? {}).length,
    left = documents ? d?.last?.left : 0,
    problem = documents ? d?.error && translateText(d.error, t) : testProblem(a, t)
  // A test that failed today is tried again a day after it started.
  const next = !documents && trial?.auto && problem ? (a.grow?.tested ?? 0) + day : 0
  return (
    <div>
      {!a.awake && !demo ? (
        <small>
          {t('grow.stopped')}{' '}
          <button
            className="autoRestart"
            onClick={() =>
              void send({ op: 'grow', ...(documents ? { documents: true } : { sessions: true }) })
            }
          >
            {t('grow.restart')}
          </button>
        </small>
      ) : (
        <small>
          {!documents
            ? t('grow.reading')
            : files
              ? t('grow.watching', { count: files })
              : t('grow.nothing')}
        </small>
      )}
      <LastResult a={a} from={from} />
      <SkillPause ctx={ctx} as={Line} />
      {!!left && <small>{t('grow.left', { count: left, most: maxOwnSkills })}</small>}
      {problem && (
        <small className="autoProblem">
          {problem} {!!next && t('review.nextTest', { time: fmt.time(next) })}
        </small>
      )}
    </div>
  )
}
