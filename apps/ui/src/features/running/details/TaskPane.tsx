import { ListTree, MessagesSquare } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Choices } from '../../../components/Choices'
import { CopyLine } from '../../../components/CopyLine'
import { Facts } from '../../../components/details/Facts'
import { localizeSample } from '../../../demo/localize'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { running } from '../../../services/api'
import { Output, outputOf } from '../../terminals/Output'
import type { DetailsProps, TalkProps } from '../Details'
import { Elapsed } from '../Elapsed'
import { iconOf } from '../icons'
import { endLabel, type Session, type Task } from '../model'
import { Phases } from '../Phases'
import { groupsOf } from '../resources'
import { ScheduleView } from '../ScheduleView'
import { SiteLink } from '../SiteLink'
import { NowLine } from '../StepLine'
import { canStop, StopTask } from '../StopTask'
import { Aggregate, LeadRow, OfSession, Part, Programs, Steps } from './parts'
import { SessionTalk } from './SessionTalk'

/** Something that a session runs. What can be done with it depends on what it is. */
export function TaskPane({
  ctx,
  live,
  s,
  task,
  talk,
  match,
  open,
}: DetailsProps & TalkProps & { s: Session; task: Task }) {
  const { t, fmt } = useI18n()
  const Icon = iconOf(task)
  const title = task.title || t(`running.one_${task.kind}`)
  const says = task.kind === 'agent' || task.kind === 'question',
    writes = task.kind === 'command' || task.kind === 'monitor'
  // A question of Fledgent itself is in the run that has asked it.
  const from = { client: s.client, key: s.key ?? s.id, agent: ctx.a.id, task: task.id }
  const kids = s.tasks.filter((x) => !x.ended && x.parent === task.id && x.id !== task.id)
  const group = groupsOf(s).find((g) => g.id === task.id)
  const inside = !canStop(task) && !task.ended && !task.load && task.kind !== 'question'
  const timer = task.kind === 'timer' && !task.ended
  const tree = live.trees.find((x) => x.id === task.tree)
  return (
    <>
      <header className="rnHead">
        <OfSession s={s} open={open} />
        <div className="rnHeadTop">
          <span className="tile" data-kind={task.kind}>
            <Icon />
          </span>
          <div>
            <h2 title={title}>{title}</h2>
            <small>
              {t(task.port ? 'running.one_site' : `running.one_${task.kind}`)}
              {!timer && ' · '}
              {task.ended ? t(endLabel(task)) : !timer && <Elapsed since={task.since} />}
            </small>
          </div>
        </div>
        {(task.port || canStop(task)) && !task.ended && (
          <div className="detailsActs">
            {task.port && <SiteLink port={task.port} words />}
            {canStop(task) && <StopTask session={s.id} task={task} sum={group?.sum} words />}
          </div>
        )}
        {says && (
          <Choices
            name="wide"
            label={title}
            chosen={talk}
            choose={(talk) => open({ pane: 'task', session: s.id, id: task.id, talk })}
            items={[
              { id: false, name: t('running.details'), icon: ListTree },
              { id: true, name: t('running.talk'), icon: MessagesSquare },
            ]}
          />
        )}
      </header>
      {says && talk ? (
        <SessionTalk from={from} ended={!!task.ended} match={match} />
      ) : (
        <>
          {task.port && !task.ended && <Site id={ctx.a.id} port={task.port} />}
          {!task.ended && task.kind === 'program' && <p>{t('running.leftBody')}</p>}
          {task.phases.length > 0 && (
            <Part name={t('running.phases')} value={task.of > 0 && t('running.agentsDone', task)}>
              <Phases list={task.phases} />
            </Part>
          )}
          {!task.ended && task.kind === 'agent' && (
            <Part name={t('running.now')}>
              <div className="rnCard rnNowBox" data-state="working">
                <NowLine doing={task.doing} steps={task.steps} />
                <Steps list={task.steps.filter((x) => x.took !== null).slice(0, 4)} />
              </div>
            </Part>
          )}
          {kids.length > 0 && (
            <Part name={t('running.runsNow')}>
              <ul className="rowList">
                {kids.map((x) => (
                  <LeadRow
                    key={x.id}
                    icon={iconOf(x)}
                    name={x.title}
                    about={t(`running.one_${x.kind}`)}
                    act={() => open({ pane: 'task', session: s.id, id: x.id })}
                  />
                ))}
              </ul>
            </Part>
          )}
          {writes && (
            <Part name={t('running.writes')}>
              {task.detail && <CopyLine text={task.detail} copy={ctx.copy} />}
              <div className="rnOutput">
                <Output {...outputOf(from)} label={title} ended={!!task.ended} />
              </div>
            </Part>
          )}
          {timer ? (
            <ScheduleView task={task} copy={ctx.copy} />
          ) : (
            !writes &&
            task.detail &&
            task.kind !== 'agent' && <CopyLine text={task.detail} copy={ctx.copy} />
          )}
          {!task.ended && !group && task.load && <Aggregate sum={task.load} />}
          {!task.ended && group && (
            <Part
              name={t('running.computer')}
              value={t('running.loadShort', {
                cpu: fmt.percent(group.sum.cpu / 100),
                memory: fmt.bytes(group.sum.memory),
              })}
            >
              <Programs list={group.list} />
            </Part>
          )}
          <Facts
            rows={[
              [t('running.model'), task.model],
              [t('running.context'), task.context > 0 && fmt.compact(task.context)],
              [t('running.worktree'), tree?.branch ?? task.tree],
              [t('running.started'), !!task.since && fmt.time(task.since)],
              [
                t('running.expires'),
                !!task.schedule?.expires && task.schedule.recurring && fmt.time(task.schedule.expires),
              ],
            ]}
          />
          {inside && (
            <p className="rnNoText">{t('running.insideClient', { client: names[s.client] })}</p>
          )}
        </>
      )}
    </>
  )
}

/** A small picture of what is at the address. The browser shows all of it. */
function Site({ id, port }: { id: string; port: number }) {
  const { t } = useI18n()
  const [shown, show] = useState<{ url: string; page?: string }>()
  useEffect(() => {
    let left = false
    // Something else than a website can answer there. Then there is no picture.
    running.page(id, port).then(
      (x) => !left && show(x),
      () => !left && show(undefined),
    )
    return () => {
      left = true
    }
  }, [id, port])
  if (!shown) return null
  return (
    <figure className="rnSiteView">
      <figcaption>{'localhost:' + port}</figcaption>
      <iframe
        title={'localhost:' + port}
        src={shown.page === undefined ? shown.url : undefined}
        srcDoc={shown.page === undefined ? undefined : localizeSample(shown.page, t)}
        referrerPolicy="no-referrer"
        sandbox={shown.page === undefined ? 'allow-scripts allow-same-origin' : 'allow-scripts'}
        tabIndex={-1}
      />
    </figure>
  )
}
