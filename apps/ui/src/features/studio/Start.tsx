import { ownTestLimit } from '@fledgent/contracts'
import { ArrowRight, FileText, MessagesSquare, Zap } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Notice } from '../../components/Notice'
import { Fact, PageBar } from '../../components/PageBar'
import { Readiness } from '../../components/Readiness'
import { Setting } from '../../components/Setting'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { total } from '../../lib/agent'
import { untested } from '../../lib/evaluation'
import { AutoCheck } from '../grow/AutoCheck'
import { testProblem } from '../grow/problem'
import { LastTest } from './LastTest'

/** The two ways to a new skill: from past sessions, and from files or folders. */
export function Start({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a, go, send, working, doing } = ctx
  const waiting = a.grow?.documents ? 0 : untested(a).length,
    files = Object.keys(a.documents?.files ?? {}).length,
    problem = testProblem(a, t)
  return (
    <>
      <PageBar
        facts={
          <>
            <Fact>{t('studio.scanned', { count: total(a) })}</Fact>
            <Fact>{t('documents.files', { count: files })}</Fact>
          </>
        }
      />
      <LastTest ctx={ctx} />
      <div className="studio">
        <section className="card pad">
          <DetailsTitle
            kind="SkillOpt-Sleep"
            mark={
              <span className="tile">
                <MessagesSquare />
              </span>
            }
          >
            {t('studio.learnFromHistory')}
          </DetailsTitle>
          <p>{t('studio.requirements')}</p>
          <Readiness a={a} />
          <AutoCheck
            ctx={ctx}
            from="sessions"
            manual={
              <button
                className="btn primary"
                disabled={working}
                onClick={() => send({ op: 'quickLearn' })}
              >
                <Zap />
                {t(doing === 'quickLearn' ? 'map.learnRunning' : 'map.learnNow')}
              </button>
            }
          />
          {a.grow?.sessions ? (
            <Notice>{t('grow.quota', { count: ownTestLimit })}</Notice>
          ) : (
            <>
              <Setting
                title={t('studio.autoPrepareTitle')}
                body={t(a.settings.enabled ? 'studio.autoPrepareOn' : 'studio.autoPrepareOff')}
              >
                <Toggle
                  label={t('common.autoPrepare')}
                  on={!!a.sleepAuto}
                  flip={() => send({ op: 'sleepAuto', enabled: !a.sleepAuto })}
                />
              </Setting>
              {problem && <Notice kind="warn">{problem}</Notice>}
              <Notice>{t('studio.quotaNotice')}</Notice>
            </>
          )}
        </section>
        <section className="card pad">
          <DetailsTitle
            kind="Resource2Skill + SkillLens"
            mark={
              <span className="tile">
                <FileText />
              </span>
            }
          >
            {t('studio.learnFromFiles')}
          </DetailsTitle>
          <p>{t('documents.subtitle')}</p>
          <button className={waiting ? 'btn primary' : 'btn'} onClick={() => go('documents')}>
            {waiting ? t('review.toTest', { count: waiting }) : t('studio.openDocuments')}
            <ArrowRight />
          </button>
        </section>
      </div>
    </>
  )
}
