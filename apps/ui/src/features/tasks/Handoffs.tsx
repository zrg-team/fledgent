import { useI18n } from '../../i18n/I18nProvider'
import { useEffect, useState } from 'react'
import {
  ArrowRightLeft,
  ArrowUpRight,
  Copy,
  FileText,
  Forward,
  Link2,
  Search,
  SquareTerminal,
  Unlink,
} from 'lucide-react'
import { clients } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { Modal } from '../../components/Modal'
import { part, warm } from '../../lib/part'
import { StartAgent } from '../terminals/StartAgent'
import { close, dialog, openSource, resolve, useDialog, useWork, type Dialog, type Work } from './work'
import { useLatestNotes, useSessionNotes } from './compacts'
import { FinishSessions, SessionEvents } from './SessionStatus'
import { FileProblem } from './FileProblem'
import { HandoffNote, taskTitle, toggle } from './HandoffNote'
import { selection } from './selection'
import {
  belongsToTask,
  completed,
  columnOf,
  ref,
  reference,
  runOf,
  sameRun,
  taskPrompt,
  taskId,
  toggleTask,
  uniqueLabels,
  type Handoff,
  type Task,
} from './model'
import { imageFiles } from './images'
import { inProject } from './location'
import { taskPath } from './store'

const HandoffReview = part(() => import('./HandoffReview').then((m) => m.HandoffReview), 'handoff')
const HandoffCompose = part(
  () => import('./HandoffCompose').then((m) => m.HandoffCompose),
  'handoffDraft',
)
const RunLibrary = part(() => import('./RunLibrary').then((m) => m.RunLibrary))
const HandoffLibrary = part(() => import('./HandoffLibrary').then((m) => m.HandoffLibrary))
const SessionHandoffs = part(() => import('./SessionHandoffs').then((m) => m.SessionHandoffs))
const unique = (items: string[]) => [...new Set(items)]
export function Handoffs({ ctx }: { ctx: Ctx }) {
  const d = useDialog()
  const ids = new Set([ctx.a.id, ...ctx.terminals.list.filter((x) => !x.ended).map((x) => x.agent)])
  for (const x of ctx.outside.list) if (x.agent && !x.copy) ids.add(x.agent)
  return (
    <>
      {[...ids].map((id) => (
        <Watch key={id} ctx={ctx} id={id} />
      ))}
      <SessionEvents ctx={ctx} paused={!!d} />
      {d?.view === 'finish' ? (
        <FinishSessions ctx={ctx} choice={d} />
      ) : (
        d && <Picker key={[d.id, d.view, d.run?.id, d.note, d.task].join()} ctx={ctx} d={d} />
      )}
    </>
  )
}
function Watch({ ctx, id }: { ctx: Ctx; id: string }) {
  useLatestNotes(ctx, id)
  return null
}

export function TaskNotes({ w, task }: { w: Work; task: Task }) {
  const { t: tr } = useI18n()
  const { id, notes } = w
  const { items: all } = useSessionNotes(w, task)
  return (
    <section className="ftSection">
      <div className="ftBetween">
        <h3>
          <ArrowRightLeft /> {tr('tasks.handoffs')} <small>{all.length}</small>
        </h3>
        <button
          className="ftText"
          aria-haspopup="dialog"
          onClick={() => dialog({ id, task: task.name, view: 'library' })}
        >
          <Forward />
          {tr('tasks.handOff')}
        </button>
      </div>
      <FileProblem files={notes} />
      {!all.length && <small>{tr('tasks.saveASessionSummaryHere')}</small>}
      {all.map((h) => (
        <HandoffNote key={h.name} w={w} h={h} task={task} />
      ))}
    </section>
  )
}
function Picker({ ctx, d: initial }: { ctx: Ctx; d: Dialog }) {
  const { t: tr } = useI18n()
  // Keep what it was opened from and its scan alive while a handoff is read or drafted.
  const [review, inspect] = useState<Dialog>()
  const d = review ?? initial
  // What is opened from the list takes its place at once.
  useEffect(() => {
    if (initial.view === 'library') ['handoff', 'handoffDraft'].forEach(warm)
  }, [])
  const { id, view } = d
  const w = useWork(ctx, id)
  const { tasks, notes, location, sources } = w
  const { run } = d
  const t = tasks.get(d.task),
    h = notes.get(d.note) ?? d.preview
  const [q, search] = useState('')
  const match = (...values: string[]) => values.join(' ').toLowerCase().includes(q.toLowerCase())
  const ready = notes.loaded && location && (location.mode === 'off' || tasks.loaded)
  const back = review && (() => inspect(undefined))
  const start = (note: Handoff) => {
    const preview = notes.get(note.name) ? undefined : note
    dialog({ id, task: d.task, note: note.name, preview, view: 'launch' })
  }
  const path = t && taskPath(tasks, t)
  const linked = h && tasks.items.filter((x) => belongsToTask(h, x, taskPath(tasks, x)))
  const eligible = linked?.filter((x) => !completed(x, tasks.columns) && !tasks.blocked(x).length)
  const selected = t ?? (eligible?.length === 1 ? eligible[0] : undefined)
  const project = ctx.db.agents.find((a) => a.id === id)
  if (view === 'launch' && project && (t || h) && ready) {
    const task = selected
    const needed = task && tasks.blocked(task)[0]
    if (needed)
      return (
        <Modal title={tr('tasks.blockedBy') + taskId(needed)} close={close} name="ftModal">
          <p>{tr('tasks.finish') + taskId(needed) + ' ' + tr('tasks.first')}</p>
          {tasks.get(needed) && (
            <button
              className="btn primary"
              onClick={() => {
                close()
                ctx.openTasks(id, 'details/' + needed)
              }}
            >
              {tasks.get(needed)!.title}
              <ArrowUpRight />
            </button>
          )}
        </Modal>
      )
    const local = inProject(location)
    const owner = task?.owners.find((id): id is (typeof clients)[number] =>
      clients.some((c) => c === id),
    )
    return (
      <StartAgent
        ctx={{ ...ctx, a: project }}
        submit={ctx.submit}
        close={close}
        from={{
          id,
          client: owner,
          owners: task?.owners,
          prompt:
            task && taskPrompt(task, tr('tasks.taskFile'), local ? undefined : taskPath(tasks, task)),
          files: task && !local ? () => imageFiles(w, task) : undefined,
          task: task?.name,
          handoff: h && selection(w, h, task?.name),
          source: task && taskTitle(task),
          started(next, client, memberName) {
            const live = ctx.terminals.find(next)
            const r = live
              ? runOf(live)
              : { client, id: next, title: task?.title || h!.run.title, at: Date.now() }
            const old = tasks.get(task?.name)
            if (old)
              tasks.put(
                {
                  ...old,
                  state:
                    tasks.blocked(old).length ||
                    columnOf(tasks.columns, old.state).stage === 'in-progress'
                      ? old.state
                      : (tasks.columns.find((c) => c.stage === 'in-progress')?.id ?? old.state),
                  owners: uniqueLabels([...old.owners, live?.memberName ?? memberName ?? r.client]),
                  runs: [r, ...old.runs],
                },
                true,
              )
            if (old) {
              ctx.terminals.choose(next)
              ctx.openTasks(id, 'manage/' + old.name + '/' + next)
            } else ctx.openTerminal(next)
          },
        }}
      >
        {ctx.error && <p role="alert">{tr('tasks.couldNotLaunchTheClient')}</p>}
      </StartAgent>
    )
  }
  const labels = {
    library: t ? tr('tasks.handOff') : tr('tasks.handoffs'),
    compose: tr('tasks.generateHandoff'),
    read: tr('tasks.handoff'),
    link: tr('tasks.linkARun'),
    run: tr('tasks.handoff'),
    connect: tr('tasks.keepWithOtherRuns'),
    assign: tr('tasks.saveWithATask'),
    launch: tr('tasks.newRun'),
  }
  const status = (
    <>
      <FileProblem files={notes} />
      <FileProblem files={tasks} />
      {w.historyError && <small>{tr('tasks.earlierSessionsCouldNotBe')}</small>}
      {t && <strong>{taskTitle(t)}</strong>}
    </>
  )
  if (view === 'run' && run)
    return <SessionHandoffs w={w} run={resolve(sources, run) ?? run} status={status} />
  const reader = view === 'read' && h && (
    <HandoffReview w={w} h={h} d={d} path={path} status={status} back={back}>
      {linked?.map((x) => (
        <button
          key={x.name}
          className="ftText"
          onClick={() => {
            close()
            ctx.openTasks(id, 'details/' + x.name)
          }}
        >
          {taskTitle(x)}
          <ArrowUpRight />
        </button>
      ))}
      <div className="ftActions">
        <button className="btn" onClick={() => dialog({ ...d, view: 'assign' })}>
          {tr('tasks.saveWithATask')}
        </button>
        <button className="btn" onClick={() => dialog({ ...d, view: 'connect' })}>
          {tr('tasks.keepWithOtherRuns')}
        </button>
      </div>
      {unique([...h.linked, ...h.used]).map((key) => {
        const target = sources.find((s) => ref(s) === key)
        return (
          <div className="ftPick" key={key}>
            <SquareTerminal />
            <div>
              <button className="ftText" disabled={!target} onClick={() => openSource(ctx, target)}>
                {target?.title || key}
              </button>
              <small>{h.used.includes(key) ? tr('tasks.usedInRun') : tr('tasks.linkedRun')}</small>
            </div>
            {h.linked.includes(key) && (
              <button
                className="btn small"
                onClick={() => notes.put({ ...h, linked: toggle(h.linked, key) }, true)}
              >
                {tr('tasks.unlink')}
              </button>
            )}
          </div>
        )
      })}
    </HandoffReview>
  )
  const composer = view === 'compose' && run && (
    <HandoffCompose
      w={w}
      run={run}
      task={t}
      again={!!d.preview}
      status={status}
      back={back}
      saved={({ name: note }) => {
        const next: Dialog = { id, task: d.task, note, view: 'read' }
        if (review) inspect(next)
        else dialog(next)
      }}
      use={start}
      useLabel={tr('tasks.handOff')}
    />
  )
  if (initial.view === 'library')
    return (
      <HandoffLibrary
        w={w}
        title={labels.library}
        task={t}
        status={status}
        generate={(source, preview) =>
          inspect({ id, task: d.task, view: 'compose', run: reference(source), preview })
        }
        use={start}
        useLabel={tr('tasks.handOff')}
        row={(note, library) => <HandoffNote library={library} open={inspect} w={w} h={note} task={t} />}
      >
        {composer || reader}
      </HandoffLibrary>
    )
  if (composer) return composer
  if (reader) return reader
  if (view === 'link' || view === 'connect')
    return (
      <RunLibrary
        w={w}
        title={labels[view]}
        mode={view}
        task={t}
        note={h}
        actions={(s, included) => {
          if ((view === 'link' && !t) || (view === 'connect' && !h)) return null
          return view === 'link' && t ? (
            <button
              className="btn small"
              aria-pressed={included}
              aria-description={s.title}
              onClick={() =>
                tasks.put(
                  {
                    ...t,
                    runs: included ? t.runs.filter((r) => !sameRun(s, r)) : [reference(s), ...t.runs],
                  },
                  true,
                )
              }
            >
              {included ? <Unlink /> : <Link2 />} {included ? tr('tasks.unlink') : tr('tasks.linkRun')}
            </button>
          ) : h ? (
            <div className="ftActions">
              <button
                className="btn small"
                onClick={() => notes.put({ ...h, linked: toggle(h.linked, ref(s)) }, true)}
              >
                {included ? tr('tasks.remove') : tr('tasks.keepWithRun')}
              </button>
              {s.terminal && !s.terminal.ended && (
                <button
                  className="btn small"
                  onClick={() => {
                    ctx.copy(h.body)
                    openSource(ctx, s)
                  }}
                >
                  <Copy />
                  {tr('tasks.copyAndOpen')}
                </button>
              )}
            </div>
          ) : null
        }}
      >
        {status}
        {view === 'connect' && <p>{tr('tasks.forAnExistingSessionCopy')}</p>}
      </RunLibrary>
    )
  return (
    <Modal title={labels[view]} close={close} name="ftModal">
      {status}
      {view === 'assign' && (
        <>
          <label className="ftSearch">
            <Search />
            <input
              type="search"
              placeholder={tr('tasks.searchTasks')}
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>

          {tasks.loaded && !tasks.items.length && (
            <button
              className="btn"
              onClick={() => {
                close()
                ctx.openTasks(id, '')
              }}
            >
              {tr('tasks.createYourFirstTask')}
            </button>
          )}
          {location?.mode === 'off' && <p>{tr('tasks.enableTasksInProjectSettings')}</p>}
          {tasks.items
            .filter((x) => match(taskTitle(x)))
            .map((x) => {
              const p = taskPath(tasks, x),
                kept = !!h && belongsToTask(h, x, p)
              return (
                <div className="ftPick" key={x.name}>
                  <FileText />
                  <div>{taskTitle(x)}</div>
                  <button
                    className="btn small"
                    onClick={() => h && notes.put(toggleTask(h, x, p), true)}
                  >
                    {kept ? tr('tasks.remove') : tr('tasks.link')}
                  </button>
                  {h && (
                    <button
                      className="btn small"
                      onClick={() => {
                        if (window.confirm(tr('tasks.copyThisPrivateSummaryInto')))
                          tasks.put(
                            {
                              ...x,
                              suffix: [
                                x.suffix,
                                '## Handoff · ' +
                                  h.run.title +
                                  '\n\n' +
                                  h.body
                                    .split('\n')
                                    .map((l) => '> ' + l)
                                    .join('\n'),
                              ]
                                .filter(Boolean)
                                .join('\n\n'),
                            },
                            true,
                          )
                      }}
                    >
                      {tr('tasks.copyIntoFile')}
                    </button>
                  )}
                </div>
              )
            })}
        </>
      )}
    </Modal>
  )
}
