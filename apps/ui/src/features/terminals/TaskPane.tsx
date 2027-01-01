import { clients } from '@fledgent/contracts'
import { CornerLeftUp, Maximize2 } from 'lucide-react'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { elapsed } from '../../lib/elapsed'
import { Elapsed } from '../running/Elapsed'
import { kinds } from '../running/icons'
import { Phases } from '../running/Phases'
import { NowLine } from '../running/StepLine'
import { Conversation } from './Conversation'
import { useFind } from './find'
import { FindButton } from './FindButton'
import { endOf, type Owner, type Work } from './model'
import { Output, outputOf } from './Output'
import { PaneTitle } from './Picker'
import { Tree } from './Tree'
import { WorkRow } from './WorkRow'

/** One sub-agent or one thing in the background: what it is, and what it says or writes. */
export function TaskPane({
  owner,
  work,
  enlarge,
}: {
  owner: Owner
  work: Work
  /** Shows only this one. Without it a button leads back to the session. */
  enlarge?: () => void
}) {
  const { t, fmt } = useI18n()
  const { client, key, agent, name } = owner
  const Icon = kinds[work.kind],
    ended = endOf(work),
    now = 'ended' in work ? undefined : work,
    title = work.title || t(`running.one_${work.kind}`)
  const from = { client, key: key ?? '', agent, task: work.id }
  // What a command writes is not a conversation.
  const find = useFind(work.kind === 'agent' && key ? from : undefined)
  const about = [
    t(`running.one_${work.kind}`),
    // The command itself is long. It has a line of its own.
    work.kind === 'agent' && work.detail,
    now?.model,
    !!now?.context && t('running.contextShort', { tokens: fmt.compact(now.context) }),
  ]
  return (
    <section className="tmPane tmTask" data-kind={work.kind} data-ended={!!ended} aria-label={title}>
      <button
        className="tmFrom"
        title={t('terminals.back')}
        aria-label={t('terminals.back') + ': ' + name}
        onClick={() => owner.show()}
      >
        <CornerLeftUp />
        <Logo index={clients.indexOf(client)} />
        <span className="cut">{name}</span>
      </button>
      <header>
        <PaneTitle
          mark={
            <span className="tmMark" data-mood={ended ? 'ended' : 'working'} aria-hidden="true">
              <Icon />
              <i />
            </span>
          }
          title={title}
          about={about.filter(Boolean).join(' · ')}
        />
        <Tree name={now?.tree} />
        <span className="tmDoing" data-mood={'failed' in work && work.failed ? 'failed' : undefined}>
          {ended ? (
            t('failed' in work && work.failed ? 'terminals.mood_failed' : 'terminals.done') +
            ' · ' +
            elapsed(t, ended - work.since)
          ) : (
            <Elapsed since={work.since} until={work.kind === 'timer' ? now?.until : null} />
          )}
        </span>
        <span className="tmTools">
          <FindButton find={find} before={enlarge} />
          {enlarge && (
            <button
              className="iconBtn"
              data-main
              data-tip={t('terminals.enlarge')}
              aria-label={t('terminals.enlarge')}
              onClick={enlarge}
            >
              <Maximize2 />
            </button>
          )}
        </span>
      </header>
      {work.kind !== 'agent' && work.detail && (
        <code className="tmCommand" title={work.detail}>
          {work.detail}
        </code>
      )}
      {work.kind === 'agent' && key ? (
        <Conversation key={work.id} from={from} ended={!!ended} find={find} />
      ) : work.reads && key ? (
        <Output key={work.id} {...outputOf(from)} label={title} ended={!!ended} />
      ) : (
        <div className="tmFacts">
          {!!now?.phases.length && <Phases list={now.phases} />}
          {work.kind === 'workflow' && <Members owner={owner} parent={work.id} />}
          {work.kind === 'timer' && now && (
            <p>
              {t('running.wakes')} · <Elapsed since={now.since} until={now.until} />
            </p>
          )}
          {work.kind === 'program' && <p>{t('running.leftBody')}</p>}
          {now?.load && (
            <p>
              {t('running.loadShort', {
                cpu: fmt.percent(now.load.cpu / 100),
                memory: fmt.bytes(now.load.memory),
              })}
            </p>
          )}
          {!now?.load && work.kind !== 'timer' && work.kind !== 'workflow' && (
            <p className="tmQuiet">{t('terminals.noRecord')}</p>
          )}
        </div>
      )}
      {now?.kind === 'agent' && (
        <footer className="tmNow">
          <NowLine doing={now.doing} steps={[]} />
        </footer>
      )}
    </section>
  )
}

/** The agents of a workflow. */
function Members({ owner, parent }: { owner: Owner; parent: string }) {
  const { t } = useI18n()
  const list: Work[] = [...(owner.look?.tasks ?? []), ...(owner.look?.past ?? [])].filter(
    (w) => w.parent === parent,
  )
  if (!list.length) return <p className="tmQuiet">{t('terminals.nothingYet')}</p>
  return (
    <div className="tmMembers">
      {list.map((w) => (
        <WorkRow key={w.id} work={w} choose={() => owner.show(w.id)} />
      ))}
    </div>
  )
}
