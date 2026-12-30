import { ArrowUpRight, FileDiff, ListTree, MessagesSquare, TriangleAlert } from 'lucide-react'
import { Choices } from '../../../components/Choices'
import { CopyLine } from '../../../components/CopyLine'
import { Facts } from '../../../components/details/Facts'
import { More } from '../../../components/More'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { resumeCommand } from '../../../lib/commands'
import { HandoffButton } from '../../tasks/HandoffButton'
import { showLive } from '../../terminals/seen'
import { canClose, useActs } from '../acts'
import type { DetailsProps } from '../Details'
import { Elapsed } from '../Elapsed'
import { titleOf, type Session } from '../model'
import { Orb } from '../Orb'
import { sumOf } from '../resources'
import { nameIn, signText } from '../signs'
import { NowLine } from '../StepLine'
import { StopButton } from '../StopButton'
import { Computer } from './Computer'
import { EffortPart } from './EffortPart'
import { FileList } from './FileList'
import { Part, Steps } from './parts'
import { SessionTalk } from './SessionTalk'
import { Used } from './Used'

/** One session, in two pages: what it does and takes, and what was said in it. */
export function SessionPane({ talk, ...props }: DetailsProps & { s: Session; talk: boolean }) {
  const { t } = useI18n()
  const { endSession } = useActs()
  const { ctx, live, s, open } = props
  const title = titleOf(s) ?? t('running.untitled')
  /** Fledgent itself asks the client, so there is no terminal behind it. */
  const run = live.runs.find((x) => x.id === s.id)
  // Without a log nobody knows what was said in it.
  const talks = !!run || !!s.key
  return (
    <>
      <header className="rnHead">
        <div className="rnHeadTop">
          <Orb client={s.client} state={s.ended ? 'ended' : s.state} />
          <div>
            <h2 title={title}>{title}</h2>
            <small>
              <em data-state={s.ended ? 'ended' : s.state}>
                {t(`running.state_${s.ended ? 'ended' : s.state}`)}
              </em>
              {' · '}
              {!s.ended && (
                <>
                  <Elapsed since={s.since || s.started} />
                  {' · '}
                </>
              )}
              {names[s.client]}
            </small>
          </div>
          {!run && (s.terminal || s.key) && (
            <HandoffButton
              id={ctx.a.id}
              run={{
                client: s.client,
                key: s.key ?? undefined,
                id: s.terminal || s.client + ':' + s.key,
                title,
                at: s.since || s.started,
              }}
            />
          )}
        </div>
        {!s.ended && (s.terminal || s.key) && (
          <div className="detailsActs">
            <button className="btn primary" onClick={() => showLive(ctx, s)}>
              <ArrowUpRight />
              {t('running.openInSessions')}
            </button>
            {!talk && canClose(s) && (
              <StopButton
                end={() => endSession(s)}
                name={title}
                sum={sumOf(s.processes)}
                stays={t(run ? 'running.stopRun' : 'running.stopSession')}
                words
              />
            )}
          </div>
        )}
        {talks && (
          <Choices
            name="wide"
            label={title}
            chosen={talk}
            choose={(talk) => open({ pane: 'session', id: s.id, talk })}
            items={[
              { id: false, name: t('running.details'), icon: ListTree },
              { id: true, name: t('running.talk'), icon: MessagesSquare },
            ]}
          />
        )}
      </header>
      {talks && talk ? <SessionTalk s={s} run={run} /> : <Now {...props} run={!!run} />}
    </>
  )
}

function Now({ ctx, live, sessions, usual, s, run, open }: DetailsProps & { s: Session; run: boolean }) {
  const { t, fmt } = useI18n()
  const title = titleOf(s)
  const tree = live.trees.find((x) => x.id === s.tree)
  const busy = !s.ended && (s.state === 'working' || s.state === 'waiting')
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
      <Part name={t(busy ? 'running.now' : 'running.lastSteps')}>
        <div className="rnCard rnNowBox" data-state={s.state}>
          {busy && <NowLine doing={s.doing} steps={s.steps} />}
          <Steps list={s.steps.filter((x) => x.took !== null).slice(0, busy ? 3 : 4)} />
        </div>
      </Part>
      {s.files.length > 0 && <FileList s={s} open={open} short />}
      <EffortPart s={s} usual={usual} />
      <Used s={s} />
      <Computer s={s} open={open} />
      <More title={t('running.moreAbout')}>
        {s.prompt && s.prompt !== title && <p>{s.prompt}</p>}
        <Facts
          rows={[
            [t('running.client'), names[s.client] + (s.name ? ' · ' + s.name : '')],
            [t('running.model'), s.model && s.model + (s.effort ? ' · ' + s.effort : '')],
            [t('running.worktree'), tree && (tree.branch ?? tree.id)],
            [t('running.branch'), !tree && s.branch],
            [t('running.subfolder'), s.folder],
            [t('running.started'), fmt.time(s.started)],
            [t('running.pid'), s.pid && String(s.pid)],
          ]}
        />
        {s.key && <CopyLine text={resumeCommand(s.client, s.key)} copy={ctx.copy} />}
        {!s.ended && !canClose(s) && <p className="rnNoText">{t('running.closeThere')}</p>}
      </More>
    </>
  )
}
