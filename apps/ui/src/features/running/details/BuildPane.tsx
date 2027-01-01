import type { LiveBuild, LiveJob, LiveJobs } from '@fledgent/contracts'
import { ArrowLeft, CirclePlay } from 'lucide-react'
import { useCallback, useState } from 'react'
import type { Ctx } from '../../../app/context'
import { CopyLine } from '../../../components/CopyLine'
import { Facts } from '../../../components/details/Facts'
import { useI18n } from '../../../i18n/I18nProvider'
import { elapsed } from '../../../lib/elapsed'
import { share } from '../../../lib/share'
import { useEvery } from '../../../lib/useEvery'
import { running } from '../../../services/api'
import { isOn, moodOf, shortOf } from '../builds'
import { Elapsed } from '../Elapsed'
import type { Open } from '../nodes'
import { Since } from '../Since'
import { BuildLink } from './BuildLink'
import { Part } from './parts'

const events = ['push', 'pull_request', 'schedule', 'workflow_dispatch', 'release'] as const

/** One CI run: why it is here, what each of its jobs does, and which change it is about. */
export function BuildPane({ ctx, b, at, open }: { ctx: Ctx; b: LiveBuild; at: number; open: Open }) {
  const { t, fmt } = useI18n()
  const { why } = b
  const tree = why.kind === 'here' && why.path
  const event = events.find((x) => x === b.event)
  return (
    <>
      <header className="rnHead">
        <button className="rnBack" onClick={() => open({ pane: 'builds' })}>
          <ArrowLeft />
          <span className="cut">{t('builds.title')}</span>
        </button>
        <div className="rnHeadTop">
          <span className="tile">
            <CirclePlay />
          </span>
          <div>
            <h2 title={b.title}>{b.name}</h2>
            <small className="rnBox" data-mood={moodOf(b, at)}>
              <em>{t(`builds.state_${b.state}`)}</em>
              {' · '}
              <Since b={b} />
            </small>
          </div>
        </div>
        <div className="detailsActs">
          <BuildLink name={b.name} url={b.url} words />
        </div>
      </header>
      <Part name={t('builds.why')}>
        <p>{t(`builds.why_${tree ? 'tree' : why.kind}`)}</p>
        {tree && <CopyLine text={tree} copy={ctx.copy} />}
      </Part>
      <Jobs key={b.id + b.attempt} project={ctx.a.id} b={b} at={at} />
      <Facts
        rows={[
          [t('builds.change'), b.title],
          [t('builds.branch'), b.branch],
          [t('builds.commit'), <code key="commit">{shortOf(b.commit)}</code>],
          [
            t('builds.run'),
            b.attempt > 1
              ? t('builds.attempt', { number: b.number, attempt: b.attempt })
              : '#' + b.number,
          ],
          [t('builds.event'), event ? t(`builds.event_${event}`) : b.event],
          [t('builds.took'), b.ended && elapsed(t, b.ended - b.since)],
          [t('builds.began'), fmt.time(b.since)],
          [t('builds.repo'), b.repo],
        ]}
      />
    </>
  )
}

/** GitHub is asked for them only when somebody opens the run, and again while it is not over. */
function Jobs({ project, b, at }: { project: string; b: LiveBuild; at: number }) {
  const { t } = useI18n()
  const [seen, set] = useState<LiveJobs>()
  const look = useCallback(
    async (current: () => boolean) => {
      const next = await running.build(project, b.id)
      if (current()) set((old) => share(old, next))
    },
    [project, b.id],
  )
  useEvery(isOn(b) ? 15000 : 3600000, b.id + b.state, look)
  return (
    <Part name={t('builds.jobs')}>
      {!seen && <p className="rnNoText">{t('common.reading')}</p>}
      {seen && !seen.jobs.length && (
        <p className="rnNoText">
          {seen.problem ? t(`builds.${seen.problem}`, { file: '' }) : t('builds.noJobs')}
        </p>
      )}
      {!!seen?.jobs.length && (
        <ul className="rowList">
          {seen.jobs.map((job) => (
            <Job key={job.id} job={job} at={at} />
          ))}
        </ul>
      )}
    </Part>
  )
}
function Job({ job, at }: { job: LiveJob; at: number }) {
  const { t } = useI18n()
  const { state, since, ended, step } = job
  const mood = state === 'failed' || state === 'waiting' ? 'look' : state === 'running' ? 'on' : 'off'
  const about = state === 'failed' && step ? t('builds.failedAt', { step }) : step
  return (
    <li className="row rnBox rnJob" data-mood={mood}>
      <i className="rnDot" aria-hidden="true" />
      <span>
        <b className="cut">{job.name}</b>
        <small>
          <em>{t(`builds.state_${state}`)}</em>
          {since !== null && ' · '}
          {since !== null &&
            (ended !== null || state !== 'running' ? (
              elapsed(t, (ended ?? at) - since)
            ) : (
              <Elapsed since={since} />
            ))}
        </small>
        {about && <small>{about}</small>}
      </span>
      {job.url && <BuildLink name={job.name} url={job.url} />}
    </li>
  )
}
