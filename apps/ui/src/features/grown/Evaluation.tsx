import { ownDraftTests } from '@fledgent/contracts'
import { ArrowRight, CircleCheck, CircleX, FlaskConical } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { Compare } from '../../components/Compare'
import { Gain } from '../../components/Gain'
import { Grade } from '../../components/Grade'
import { More } from '../../components/More'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { Advanced } from '../grow/Advanced'
import { Checks } from '../skills/Checks'
import { measured, type Grown, type Score } from './model'

/** Every result there is: past sessions, a test by a client and the local checks. */
export function Evaluation({ ctx, g, test }: { ctx: Ctx; g: Grown; test?: () => void }) {
  const { t } = useI18n()
  const { kit, scores, testing } = g
  const auto = g.fromDocument && !!ctx.a.grow?.documents
  const tested = scores.some((x) => x.by === 'client')
  const byHand = (
    <button className="btn" disabled={ctx.working} onClick={test}>
      <FlaskConical />
      {t(tested ? 'grown.testAgain' : 'grown.test')}
    </button>
  )
  return (
    <section className="grownPart">
      <h3>{t('grown.result')}</h3>
      {scores.map((score) => (
        <Compared key={score.by} g={g} score={score} />
      ))}
      {testing ? (
        <p>
          {testing.state === 'testing'
            ? t('review.state_testing', { step: testing.step, steps: testing.steps })
            : t('review.waitingHint')}
        </p>
      ) : (
        !scores.length && (
          <p>{auto ? t('grown.untestedAuto', { count: ownDraftTests }) : t('grown.untestedHint')}</p>
        )
      )}
      {kit && (
        <More
          title={
            <>
              <Grade grade={kit.grade} score={kit.score} />
              <span className="grow">
                {t('skills.gradeScore', { grade: kit.grade, score: kit.score })}
              </span>
            </>
          }
        >
          <Checks checks={kit.checks} />
        </More>
      )}
      {test && (auto ? <Advanced>{byHand}</Advanced> : byHand)}
    </section>
  )
}

function Compared({ g: { s, kit }, score }: { g: Grown; score: Score }) {
  const { t, fmt } = useI18n()
  const test = score.by === 'client' ? kit?.test : undefined
  const sessions = score.by === 'sessions' ? measured(s) : []
  return (
    <div className="grownScore">
      <div className="between">
        <b>
          {test?.client ? t('grown.byClient', { client: names[test.client] }) : t('grown.bySessions')}
        </b>
        <b className={score.after > score.before ? 'grownGain' : ''}>
          <Gain from={score.before} to={score.after} />
        </b>
      </div>
      <Compare before={score.before} after={score.after} />
      {test ? (
        <>
          {test.with === 1 && test.without === 1 && <small>{t('grown.easyHint')}</small>}
          <small>
            {test.trigger !== undefined &&
              t('grown.picked', { percent: Math.round(test.trigger * 100) + '%' }) + ' · '}
            {fmt.time(test.at)}
          </small>
        </>
      ) : (
        <small>{t('grown.sessionsHint')}</small>
      )}
      {!!sessions.length && (
        <More title={t('grown.testSessions', { count: sessions.length })}>
          <ul className="grownTests">
            {sessions.map((e) => (
              <li key={e.id} title={e.id}>
                <span>
                  {names[e.client]}
                  <small>{t('grown.expected', { command: e.expected })}</small>
                </span>
                <Mark right={e.before > 0} />
                <ArrowRight />
                <Mark right={e.after > 0} />
              </li>
            ))}
          </ul>
        </More>
      )}
    </div>
  )
}

function Mark({ right }: { right: boolean }) {
  const { t } = useI18n()
  const Icon = right ? CircleCheck : CircleX
  return (
    <span className={right ? 'markRight' : 'markWrong'}>
      <Icon aria-hidden="true" />
      {t(right ? 'grown.right' : 'grown.wrong')}
    </span>
  )
}
