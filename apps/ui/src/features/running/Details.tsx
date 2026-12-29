import { clients, type Live, type LiveLoad, type LiveProgram } from '@fledgent/contracts'
import { ChevronRight, LogIn, Square, SquareTerminal } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { CopyLine } from '../../components/CopyLine'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { Facts, type FactRow } from '../../components/details/Facts'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { terminal } from '../../services/api'
import { useAct } from '../terminals/useAct'
import { Elapsed } from './Elapsed'
import { kinds } from './icons'
import { load, titleOf, type Session, type Task } from './model'
import type { Open, Selection } from './nodes'
import { Phases } from './Phases'
import { StepLine } from './StepLine'

type Props = {
  ctx: Ctx
  sel: Selection
  live: Live
  sessions: Session[]
  open: Open
  close: () => void
}

/** Everything about one node, beside the map. */
export function Details(props: Props) {
  return (
    <DetailsPanel of={Object.values(props.sel).join(' ')} close={props.close}>
      <Body {...props} />
    </DetailsPanel>
  )
}

function Body({ ctx, sel, live, sessions, open }: Props) {
  const { t, fmt } = useI18n()
  if (sel.pane === 'folder' || sel.pane === 'tree') {
    const tree = sel.pane === 'tree' ? live.trees.find((x) => x.id === sel.id) : undefined
    if (sel.pane === 'tree' && !tree) return <Gone />
    const all = load(live)
    const here = sessions.filter((s) => (tree ? s.tree === tree.id : !s.tree))
    return (
      <>
        <div className="eyeline">{t(tree ? 'running.worktree' : 'running.folder')}</div>
        <h2>{tree?.branch ?? tree?.id ?? ctx.a.root.split(/[\\/]/).filter(Boolean).at(-1)}</h2>
        <CopyLine text={tree?.path ?? ctx.a.root} copy={ctx.copy} />
        <Facts
          rows={[
            [t('running.branch'), tree ? tree.branch : live.branch],
            [t('running.cpu'), !tree && fmt.percent(all.cpu / 100)],
            [t('running.memory'), !tree && fmt.bytes(all.memory)],
          ]}
        />
        <Sessions list={here} open={open} />
        {!tree && live.trees.length > 0 && (
          <section>
            <h3>{t('running.worktrees', { count: live.trees.length })}</h3>
            <ul className="rowList">
              {live.trees.map((x) => (
                <li key={x.id}>
                  <button onClick={() => open({ pane: 'tree', id: x.id })}>
                    <span className="cut">{x.branch ?? x.id}</span>
                    <small>
                      {t('running.sessionsHere', {
                        count: sessions.filter((s) => s.tree === x.id && !s.ended).length,
                      })}
                    </small>
                    <ChevronRight />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </>
    )
  }
  if (sel.pane === 'outside') return <Programs list={live.programs} />
  const s = sessions.find((x) => x.id === (sel.pane === 'session' ? sel.id : sel.session))
  if (!s) return <Gone />
  if (sel.pane === 'session') return <OneSession ctx={ctx} live={live} s={s} open={open} />
  const task = s.tasks.find((x) => x.id === sel.id)
  return task ? <OneTask ctx={ctx} live={live} s={s} task={task} open={open} /> : <Gone />
}

function OneSession({ ctx, live, s, open }: { ctx: Ctx; live: Live; s: Session; open: Open }) {
  const { t, fmt } = useI18n()
  const title = titleOf(s) ?? t('running.untitled')
  const tree = live.trees.find((x) => x.id === s.tree)
  /** Fledgent itself asks the client, so there is no terminal behind it. */
  const run = live.runs.find((x) => x.id === s.id)
  const { busy, act } = useAct(ctx)
  return (
    <>
      <div className="eyeline">
        {t(`running.state_${s.ended ? 'ended' : s.state}`)}
        {!s.ended && (
          <>
            {' · '}
            <Elapsed since={s.since || s.started} />
          </>
        )}
      </div>
      <h2>{title}</h2>
      {run && <p>{t('terminals.runAbout', { client: names[s.client] })}</p>}
      {s.terminal && !s.ended && (
        <button className="btn primary" onClick={() => ctx.openTerminal(s.terminal!)}>
          <SquareTerminal />
          {t(run ? 'terminals.openRun' : 'terminals.open')}
        </button>
      )}
      {run && (
        <button className="btn" disabled={busy} onClick={() => void act(() => terminal.stop(run.id))}>
          <Square />
          {t(busy ? 'tidy.stopping' : 'tidy.stop')}
        </button>
      )}
      {!s.terminal && !s.ended && s.key && (
        <button
          className="btn primary"
          onClick={() => ctx.bringIn({ client: s.client, key: s.key!, title, dir: ctx.a.root })}
        >
          <LogIn />
          {t('terminals.moveHere')}
        </button>
      )}
      {s.prompt && s.prompt !== title && (
        <section>
          <h3>{t('running.asked')}</h3>
          <p>{s.prompt}</p>
        </section>
      )}
      <Facts
        rows={[
          [t('running.client'), names[s.client] + (s.name ? ' · ' + s.name : '')],
          [t('running.model'), s.model && s.model + (s.effort ? ' · ' + s.effort : '')],
          [t('running.context'), s.context > 0 && contextOf(fmt.compact, s.context, s.window)],
          [t('running.worktree'), tree && (tree.branch ?? tree.id)],
          [t('running.branch'), !tree && s.branch],
          [t('running.subfolder'), s.folder],
          [t('running.started'), fmt.time(s.started)],
          ...loadRows(t, fmt, s.load),
          [t('running.pid'), s.pid && String(s.pid)],
        ]}
      />
      <Steps list={s.steps} />
      <Tasks session={s.id} list={s.tasks} open={open} />
      {s.key && (
        <section>
          <h3>{t('running.resume')}</h3>
          <CopyLine text={resume[s.client] + s.key} copy={ctx.copy} />
        </section>
      )}
    </>
  )
}
const resume: Record<Session['client'], string> = {
  claude: 'claude --resume ',
  codex: 'codex resume ',
  opencode: 'opencode --session ',
}

function OneTask({
  ctx,
  live,
  s,
  task,
  open,
}: {
  ctx: Ctx
  live: Live
  s: Session
  task: Task
  open: Open
}) {
  const { t, fmt } = useI18n()
  const tree = live.trees.find((x) => x.id === task.tree)
  const parent = s.tasks.find((x) => x.id === task.parent)
  const code = !['agent', 'question', 'workflow', 'timer'].includes(task.kind)
  return (
    <>
      <div className="eyeline">
        {t(`running.one_${task.kind}`)}
        {' · '}
        {task.ended ? (
          t('running.ended')
        ) : (
          <Elapsed since={task.since} until={task.kind === 'timer' ? task.until : null} />
        )}
      </div>
      <h2>{task.title || t(`running.one_${task.kind}`)}</h2>
      {task.kind === 'question' && !task.ended && (
        <button className="btn primary" onClick={() => ctx.openTerminal(s.id, task.id)}>
          <SquareTerminal />
          {t('terminals.openRun')}
        </button>
      )}
      {task.detail && (code ? <CopyLine text={task.detail} copy={ctx.copy} /> : <p>{task.detail}</p>)}
      {task.kind === 'program' && <p>{t('running.leftBody')}</p>}
      {task.phases.length > 0 && (
        <section>
          <h3>{t('running.phases')}</h3>
          <Phases list={task.phases} />
        </section>
      )}
      <Facts
        rows={[
          [t('running.agents'), task.of > 0 && t('running.agentsDone', task)],
          [t('running.model'), task.model],
          [t('running.context'), task.context > 0 && contextOf(fmt.compact, task.context, null)],
          [t('running.worktree'), tree && (tree.branch ?? tree.id)],
          [t('running.started'), fmt.time(task.since)],
          ...(task.load ? loadRows(t, fmt, task.load) : []),
        ]}
      />
      {task.line && (
        <section>
          <h3>{t('running.lastLine')}</h3>
          <code className="codeText">{task.line}</code>
        </section>
      )}
      <Steps list={task.steps} />
      <Tasks session={s.id} list={s.tasks.filter((x) => x.parent === task.id)} open={open} />
      {task.output && (
        <section>
          <h3>{t('running.output')}</h3>
          <CopyLine text={task.output} copy={ctx.copy} />
        </section>
      )}
      <section>
        <h3>{t('running.startedBy')}</h3>
        <ul className="rowList">
          <li>
            <button
              onClick={() =>
                open(
                  parent
                    ? { pane: 'task', session: s.id, id: parent.id }
                    : { pane: 'session', id: s.id },
                )
              }
            >
              <span className="cut">{parent?.title || titleOf(s) || names[s.client]}</span>
              <ChevronRight />
            </button>
          </li>
        </ul>
      </section>
    </>
  )
}

function Programs({ list }: { list: LiveProgram[] }) {
  const { t, fmt } = useI18n()
  const groups = [
    { key: 'left', list: list.filter((p) => p.left && !p.editor) },
    { key: 'others', list: list.filter((p) => !p.left && !p.editor) },
    { key: 'editor', list: list.filter((p) => p.editor) },
  ] as const
  return (
    <>
      <div className="eyeline">{t('running.programs', { count: list.length })}</div>
      <h2>{t('running.outside')}</h2>
      <p>{t('running.outsideBody')}</p>
      {groups.map(
        (g) =>
          g.list.length > 0 && (
            <section key={g.key}>
              <h3>{t(`running.group_${g.key}`)}</h3>
              <ul className="rowList">
                {g.list.map((p) => (
                  <li key={p.pid} className="rnProgram">
                    <code>{p.label}</code>
                    <small>
                      <Elapsed since={p.since} />
                      {' · '}
                      {fmt.bytes(p.load.memory)}
                      {' · '}
                      {t('running.processes', { count: p.load.count })}
                      {' · PID '}
                      {p.pid}
                    </small>
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
    </>
  )
}

function Gone() {
  const { t } = useI18n()
  return (
    <>
      <h2>{t('running.goneTitle')}</h2>
      <p>{t('running.goneBody')}</p>
    </>
  )
}

function Sessions({ list, open }: { list: Session[]; open: Open }) {
  const { t } = useI18n()
  if (!list.length) return null
  return (
    <section>
      <h3>{t('running.sessionsHere', { count: list.length })}</h3>
      <ul className="rowList">
        {list.map((s) => (
          <li key={s.id}>
            <button onClick={() => open({ pane: 'session', id: s.id })}>
              <Logo index={clients.indexOf(s.client)} />
              <span className="cut">{titleOf(s) ?? names[s.client]}</span>
              <small>{t(`running.state_${s.ended ? 'ended' : s.state}`)}</small>
              <ChevronRight />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Tasks({ session, list, open }: { session: string; list: Task[]; open: Open }) {
  const { t } = useI18n()
  if (!list.length) return null
  return (
    <section>
      <h3>{t('running.runsNow')}</h3>
      <ul className="rowList">
        {list.map((x) => {
          const Icon = kinds[x.kind]
          return (
            <li key={x.id}>
              <button onClick={() => open({ pane: 'task', session, id: x.id })}>
                <Icon />
                <span className="cut">{x.title || t(`running.one_${x.kind}`)}</span>
                <small>{x.title && t(`running.one_${x.kind}`)}</small>
                <ChevronRight />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Steps({ list }: { list: Session['steps'] }) {
  const { t } = useI18n()
  if (!list.length) return null
  return (
    <section>
      <h3>{t('running.lastSteps')}</h3>
      <div className="rnSteps">
        {list.map((x) => (
          <StepLine key={x.at + x.label} step={x} />
        ))}
      </div>
    </section>
  )
}

type I18n = ReturnType<typeof useI18n>
const loadRows = (t: I18n['t'], fmt: I18n['fmt'], x: LiveLoad): FactRow[] => [
  [t('running.cpu'), fmt.percent(x.cpu / 100)],
  [t('running.memory'), fmt.bytes(x.memory) + ' · ' + t('running.processes', { count: x.count })],
]
const contextOf = (short: (n: number) => string, used: number, window: number | null) =>
  short(used) + (window ? ' / ' + short(window) : '')
