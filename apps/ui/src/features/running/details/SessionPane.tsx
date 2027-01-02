import {
  ArrowUpRight,
  CornerLeftUp,
  FileDiff,
  ListTree,
  MessageCircleQuestion,
  MessagesSquare,
  SquareTerminal,
  TriangleAlert,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Choices } from '../../../components/Choices'
import { CopyLine } from '../../../components/CopyLine'
import { Facts } from '../../../components/details/Facts'
import { More } from '../../../components/More'
import { Terminal } from '../../../components/Terminal'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { resumeCommand } from '../../../lib/commands'
import { TasksButton } from '../../tasks/TasksButton'
import { HandoffButton } from '../../tasks/HandoffButton'
import { sourceOfRun } from '../../terminals/source'
import { canClose, useActs } from '../acts'
import { AskForm } from '../asks/AskForm'
import { askName, type Asker } from '../asks/model'
import type { DetailsProps, TalkProps } from '../Details'
import { Elapsed } from '../Elapsed'
import { originOf } from '../groups'
import { titleOf, type Session } from '../model'
import { Orb } from '../Orb'
import { isOwnRun } from '../ownRuns'
import { loadOf } from '../resources'
import { nameIn, signText } from '../signs'
import { openFiles } from '../source'
import { NowLine } from '../StepLine'
import { StopButton } from '../StopButton'
import { Computer } from './Computer'
import { EffortPart } from './EffortPart'
import { FileList } from './FileList'
import { LeadRow, Part, Steps } from './parts'
import { SessionTalk } from './SessionTalk'
import { Used } from './Used'

/** Session details and the live terminal or saved conversation beside the map. */
export function SessionPane({ talk, match, ...props }: DetailsProps & TalkProps & { s: Session }) {
  const { t } = useI18n()
  const { endSession, openSession } = useActs()
  const { ctx, live, s, open, answered } = props
  const title = titleOf(s) ?? t('running.untitled')
  /** Fledgent itself asks the client, so there is no terminal behind it. */
  const run = live.runs.find((x) => x.id === s.id)
  // A run search spans all its questions, including earlier ones. A normal visit follows the newest.
  const key = match && isOwnRun(s) ? s.id : s.key
  const from = run && !match ? sourceOfRun(run) : key ? { client: s.client, key } : undefined
  const linked = !!s.terminal || !!s.key
  // A search hit belongs to the full log, even when it has scrolled out of the terminal.
  const [finished, setFinished] = useState<string>()
  const terminal = !s.ended && !isOwnRun(s) && s.terminal !== finished ? s.terminal : null
  const showing = talk && !match && terminal
  const { watch, refresh } = ctx.terminals
  useEffect(() => {
    if (!showing) return
    watch(showing)
    return () => watch(undefined)
  }, [showing, watch])
  const session = {
    client: s.client,
    key: s.key ?? undefined,
    id: s.terminal || s.client + ':' + s.key,
    title,
    at: s.since || s.started,
  }
  const asker = s.asks && !s.ended ? (s as Asker) : undefined
  const ask = asker && (
    <section className="rnAskPart" aria-label={t(askName(asker.asks), { client: names[s.client] })}>
      <h3>
        <MessageCircleQuestion />
        {t(askName(asker.asks), { client: names[s.client] })}
      </h3>
      <AskForm key={asker.asks.id} s={asker} done={answered} />
    </section>
  )
  return (
    <>
      <header className="rnHead">
        <div className="rnHeadTop">
          <Orb client={s.client} state={s.ended ? 'ended' : s.state} session={s} />
          <div>
            <h2 title={title}>{title}</h2>
            <small>
              <em data-state={s.ended ? 'ended' : s.state}>
                {t(`running.state_${s.ended ? 'ended' : s.state}`)}
              </em>
              {' · '}
              {!s.ended && !!(s.since || s.started) && (
                <>
                  <Elapsed since={s.since || s.started} />
                  {' · '}
                </>
              )}
              {s.memberName && s.memberName + ' · '}
              {names[s.client]} · {originOf(s, t).name}
            </small>
          </div>
          {linked && !isOwnRun(s) && <TasksButton ctx={ctx} id={ctx.a.id} run={session} />}
        </div>
        {linked && (
          <Choices
            name="wide"
            label={title}
            chosen={talk}
            choose={(talk) => open({ pane: 'session', id: s.id, talk })}
            items={[
              { id: false, name: t('running.details'), icon: ListTree },
              {
                id: true,
                name: t('running.hit_session'),
                icon: terminal ? SquareTerminal : MessagesSquare,
              },
            ]}
          />
        )}
      </header>
      {linked && talk ? (
        <>
          {terminal && match && (
            <button className="tmFrom" onClick={() => open({ pane: 'session', id: s.id, talk: true })}>
              <CornerLeftUp />
              <span className="cut">{t('terminals.backToTerminal')}</span>
            </button>
          )}
          {showing ? (
            <Terminal
              key={showing}
              id={showing}
              client={s.client}
              label={title}
              active
              ended={() => {
                setFinished(showing)
                void refresh()
              }}
            />
          ) : !from && !run ? (
            <p className="rnNoText">{t('questions.missing')}</p>
          ) : (
            <SessionTalk
              from={from}
              match={match}
              works={s.state === 'working' && !s.ended ? s.since || s.started : undefined}
              ended={!!s.ended}
            />
          )}
          {ask}
        </>
      ) : (
        <>
          {ask}
          <Now {...props} run={!!run} />
        </>
      )}
      {linked && (!s.ended || !isOwnRun(s)) && (
        <footer className="rnSessionActions">
          {!talk && canClose(s) && (
            <StopButton
              end={() => endSession(s)}
              name={title}
              sum={loadOf(s)}
              stays={t(run ? 'running.stopRun' : 'running.stopSession')}
              words
            />
          )}
          {!run && <HandoffButton words id={ctx.a.id} run={session} />}
          {!s.ended && (
            <button className={asker ? 'btn' : 'btn primary'} onClick={() => openSession(s)}>
              {t('running.openInSessions')}
              <ArrowUpRight />
            </button>
          )}
        </footer>
      )}
    </>
  )
}

function Now({
  ctx,
  live,
  sessions,
  source,
  usual,
  s,
  run,
  open,
}: DetailsProps & { s: Session; run: boolean }) {
  const uncommitted = openFiles(source, sessions)[s.id]
  const { t, fmt } = useI18n()
  const title = titleOf(s)
  const tree = live.trees.find((x) => x.id === s.tree)
  const busy = !s.ended && (s.state === 'working' || (s.state === 'waiting' && !!s.doing))
  return (
    <>
      {run && <p>{t('terminals.runAbout', { client: names[s.client] })}</p>}
      {s.signs.length > 0 && !s.ended && (
        <ul className="rnSigns">
          {s.signs.map((x) => (
            <li key={x.kind + ('what' in x ? x.what : '')}>
              <TriangleAlert />
              <div>
                <b>{signText(x, t)}</b>
                <p>
                  {x.kind === 'clash'
                    ? t('running.sign_clashWhy', { other: nameIn(sessions, x.other, t) })
                    : t(`running.sign_${x.kind}Why`)}
                </p>
                {x.kind === 'clash' ? (
                  <button
                    className="link"
                    onClick={() => open({ pane: 'file', session: s.id, path: x.what })}
                  >
                    <FileDiff />
                    {t('running.seeChange')}
                  </button>
                ) : (
                  <button
                    className="link"
                    onClick={() => open({ pane: 'session', id: s.id, talk: true })}
                  >
                    <MessagesSquare />
                    {t('running.seeTalk')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {(busy || s.steps.some((x) => x.took !== null)) && (
        <Part name={t(busy ? 'running.now' : 'running.lastSteps')}>
          <div className="rnCard rnNowBox" data-state={s.state}>
            {busy && <NowLine doing={s.doing} steps={s.steps} />}
            <Steps list={s.steps.filter((x) => x.took !== null).slice(0, busy ? 3 : 4)} />
          </div>
        </Part>
      )}
      {s.files.length > 0 && <FileList s={s} open={open} short />}
      {!s.files.length && uncommitted && (
        <Part name={t('source.title')}>
          <ul className="rowList">
            <LeadRow
              icon={FileDiff}
              name={t('source.openFiles', { count: uncommitted.count })}
              about={uncommitted.branch}
              act={() => open({ pane: 'source', tree: uncommitted.tree })}
            />
          </ul>
        </Part>
      )}
      <EffortPart s={s} usual={usual} />
      <Used s={s} />
      <Computer s={s} open={open} />
      <More title={t('running.moreAbout')}>
        {s.prompt && s.prompt !== title && <p>{s.prompt}</p>}
        <Facts
          rows={[
            [t('running.client'), names[s.client] + (s.name ? ' · ' + s.name : '')],
            [t('running.model'), s.model && s.model + (s.effort ? ' · ' + s.effort : '')],
            [t('running.worktree'), tree?.branch ?? s.tree],
            [t('running.branch'), !tree && s.branch],
            [t('running.subfolder'), s.folder],
            [t('running.started'), !!s.started && fmt.time(s.started)],
            [t('running.pid'), s.pid && String(s.pid)],
          ]}
        />
        {s.key && <CopyLine text={resumeCommand(s.client, s.key)} copy={ctx.copy} />}
        {!s.ended && !canClose(s) && <p className="rnNoText">{t('running.closeThere')}</p>}
      </More>
    </>
  )
}
