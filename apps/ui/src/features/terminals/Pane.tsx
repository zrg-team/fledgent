import { HandoffButton } from '../tasks/HandoffButton'
import { runOf } from '../tasks/runs'
import { TasksButton } from '../tasks/TasksButton'
import type { AgentTerminal } from '@fledgent/contracts'
import { CornerLeftUp, FolderOpen, Maximize2, Power } from 'lucide-react'
import { use, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Terminal } from '../../components/Terminal'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { terminal } from '../../services/api'
import { Conversation } from './Conversation'
import { Doing } from './Doing'
import { Ended } from './Ended'
import { Files } from './files'
import { RunMenu, useRunOptions } from './RunFields'
import { useFind } from './find'
import { FindButton } from './FindButton'
import { MadeButton } from './MadeButton'
import { TeamApprovals } from '../team/TeamApprovals'
import { PeerMessages } from '../team/PeerMessages'
import { MessageStrip } from '../messages/Strip'
import { Mark } from './Mark'
import { LiveRail } from './MessageRail'
import { MemberMark } from './MemberMark'
import { leavesTalk, moodOf, nameOf } from './model'
import { PaneTitle } from './Picker'
import { SessionDialogue } from './SessionDialogue'
import { roomFor } from './room'
import { Tree } from './Tree'
import { useAct } from './useAct'
import type { Made } from './useMade'

/** One session: what it is about, how it is doing, and the terminal to work in. */
export function Pane({
  ctx,
  x,
  active,
  enlarge,
  agent,
  made,
}: {
  ctx: Ctx
  x: AgentTerminal
  active: boolean
  /** Shows only this one. Absent when it is the only one already. */
  enlarge?: () => void
  /** On the page of this project. Its name and the ways to its other pages are around it. */
  agent?: string
  /** What it has made, for the button that shows it. */
  made?: Made
}) {
  const { t, fmt } = useI18n()
  const { terminals } = ctx,
    { busy, act } = useAct(ctx)
  const files = use(Files)
  const [empty, setEmpty] = useState(false)
  const source = x.resume ? { client: x.client, key: x.resume } : undefined
  const find = useFind(source)
  const mood = moodOf(x),
    title = nameOf(x),
    view = ctx.db.agents.find((a) => a.id === x.agent),
    project = view?.name
  const run = useRunOptions(view, x.client, x.id)
  /** The same conversation in a new terminal, in the place of this one. */
  async function goOn() {
    const { agent, client, resume } = x
    const next = await terminal.start({
      agent,
      client,
      resume,
      options: run.options,
      size: roomFor(),
    })
    // The page only stays with a session that the list has.
    await terminals.refresh()
    terminals.choose(next)
    await terminal.close(x.id)
  }
  const tools = (
    <>
      {x.ended && x.resume && view && <RunMenu run={run} />}
      {view && <TasksButton openTask={made?.openTask} ctx={ctx} id={view.id} run={runOf(x)} />}
      <HandoffButton id={x.agent} run={runOf(x)} />
      <FindButton find={find} before={enlarge} />
      {project && !agent && (
        <button
          className="iconBtn"
          data-tip={t('terminals.openProject')}
          aria-label={t('terminals.openProject')}
          onClick={() => ctx.openProject(x.agent)}
        >
          <FolderOpen />
        </button>
      )}
      <MadeButton made={made} />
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
      {!x.ended && (
        <button
          className="iconBtn"
          data-tip={t('terminals.end')}
          aria-label={t('terminals.end')}
          disabled={busy}
          onClick={() => act(() => terminal.stop(x.id))}
        >
          <Power />
        </button>
      )}
    </>
  )
  const goes = !!x.resume && !!project,
    bare = leavesTalk(x, empty)
  return (
    <section
      className="tmPane"
      data-active={active}
      data-mood={mood}
      aria-label={title}
      onFocusCapture={() => !active && terminals.choose(x.id)}
    >
      <header>
        <PaneTitle
          mark={<Mark x={x} mood={mood}>{x.member ? <MemberMark session={x} icon={view?.icon} /> : undefined}</Mark>}
          title={title}
          about={[
            !agent && (project ?? t('terminals.otherProject')),
            x.memberName,
            names[x.client],
            !!x.look?.context && t('running.contextShort', { tokens: fmt.compact(x.look.context) }),
          ]
            .filter(Boolean)
            .join(' · ')}
          session={x.resume ? { id: x.resume, copy: ctx.copy } : undefined}
        />
        <Tree name={x.look?.tree} />
        <Doing x={x} mood={mood} />
        <span className="tmTools">{tools}</span>
      </header>
      {x.member && !x.ended && <TeamApprovals project={x.agent} member={x.member} />}
      {x.member && !x.ended && !find.find && <PeerMessages key={x.id} session={x} />}
      {!find.find && <MessageStrip ctx={ctx} x={x} />}
      {bare ? (
        source ? (
          <Conversation from={source} ended find={find} />
        ) : (
          <div className="terminalBox" />
        )
      ) : (
        <>
          {/* A terminal only knows its last lines, so the search is about the whole conversation. */}
          {source && find.find && (
            <>
              <button className="tmFrom" onClick={find.close}>
                <CornerLeftUp />
                <span className="cut">{t('terminals.backToTerminal')}</span>
                <span className="cut">{t('terminals.savedTalk')}</span>
              </button>
              <Conversation from={source} ended={!!x.ended} find={find} />
            </>
          )}
          <SessionDialogue ctx={ctx} x={x} hidden={!!find.find} enlarge={enlarge}>
            <div className="tmTalkBox">
              <Terminal
                key={x.id}
                id={x.id}
                client={x.client}
                label={title}
                hidden={!!find.find}
                active={active && !find.find}
                files={files}
                ended={(empty) => {
                  setEmpty(empty)
                  void terminals.refresh()
                }}
              />
              {source && !find.find && !enlarge && (
                <LiveRail key={source.key} from={source} jump={find.jump} ended={!!x.ended} />
              )}
            </div>
          </SessionDialogue>
        </>
      )}
      {x.ended && (
        <Ended
          message={t(
            `terminals.body_${x.ended.lost ? 'lost' : bare && mood === 'failed' ? 'ended' : (mood as 'ended' | 'stopped' | 'failed')}`,
          )}
          busy={busy || run.invalid}
          remove={() => act(() => terminal.close(x.id))}
          resume={goes ? () => act(goOn) : undefined}
        />
      )}
    </section>
  )
}
