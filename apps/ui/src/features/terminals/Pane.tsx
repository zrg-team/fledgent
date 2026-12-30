import { HandoffButton } from '../tasks/HandoffButton'
import { runOf } from '../tasks/runs'
import type { AgentTerminal } from '@fledgent/contracts'
import { CornerLeftUp, FolderOpen, Maximize2, Power, RotateCw } from 'lucide-react'
import { use, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Terminal } from '../../components/Terminal'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { terminal } from '../../services/api'
import { Conversation } from './Conversation'
import { Doing } from './Doing'
import { Files } from './files'
import { useFind } from './find'
import { FindButton } from './FindButton'
import { Locked } from './Locked'
import { MadeButton } from './MadeButton'
import { Mark } from './Mark'
import { leavesTalk, moodOf, nameOf } from './model'
import { PaneTitle } from './Picker'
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
    project = ctx.db.agents.find((a) => a.id === x.agent)?.name
  /** The same conversation in a new terminal, in the place of this one. */
  async function goOn() {
    const { agent, client, resume } = x
    const next = await terminal.start({ agent, client, resume, size: roomFor() })
    // The page only stays with a session that the list has.
    await terminals.refresh()
    terminals.choose(next)
    await terminal.close(x.id)
  }
  const tools = (
    <>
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
  const end = x.ended && (
    <>
      <p>
        {t(
          `terminals.body_${x.ended.lost ? 'lost' : bare && mood === 'failed' ? 'ended' : (mood as 'ended' | 'stopped' | 'failed')}`,
        )}{' '}
        {goes && t('terminals.canResume')}
      </p>
      <button className="btn" disabled={busy} onClick={() => act(() => terminal.close(x.id))}>
        {t('terminals.remove')}
      </button>
      {goes && (
        <button className="btn primary" disabled={busy} onClick={() => act(goOn)}>
          <RotateCw />
          {t(busy ? 'terminals.starting' : 'terminals.resume')}
        </button>
      )}
    </>
  )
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
          mark={<Mark x={x} mood={mood} />}
          title={title}
          about={[
            !agent && (project ?? t('terminals.otherProject')),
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
        </>
      )}
      {x.ended &&
        (bare && goes ? (
          <Locked client={x.client} hint={t('terminals.locked', { button: t('terminals.resume') })}>
            {end}
          </Locked>
        ) : (
          <footer>{end}</footer>
        ))}
    </section>
  )
}
