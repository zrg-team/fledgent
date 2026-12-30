import { useI18n } from '../../i18n/I18nProvider'
import { useEffect, useState } from 'react'
import {
  ArrowRightLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  FileText,
  Link2,
  Play,
  Plus,
  Search,
  SquareTerminal,
} from 'lucide-react'
import { clients } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { Modal } from '../../components/Modal'
import { names } from '../../lib/clients'
import { StartAgent } from '../terminals/StartAgent'
import { close, dialog, openSource, resolve, transcript, useDialog, useWork, type Work } from './work'
import { useLatestNotes, useSessionNotes } from './compacts'
import {
  belongsToTask,
  completed,
  columnOf,
  draft,
  taskMarkdown,
  noteMarkdown,
  ref,
  reference,
  runOf,
  sameRun,
  sameSession,
  stable,
  summary,
  taskId,
  toggleTask,
  type Handoff,
  type Run,
  type Task,
} from './model'
import { taskPath, type Folder } from './store'

type Choice = NonNullable<ReturnType<typeof useDialog>>
const unique = (items: string[]) => [...new Set(items)]
const toggle = (items: string[], value: string) =>
  items.includes(value) ? items.filter((x) => x !== value) : [...items, value]
const title = (t: Task) => '#' + taskId(t.name) + ' · ' + t.title
export function FileProblem({ files }: { files: Folder<'tasks'> | Folder<'handoffs'> }) {
  const { t: tr } = useI18n()
  return (
    <>
      {files.error && (
        <div role="alert" className="ftProblem">
          {tr(files.error)}{' '}
          <button className="btn small" onClick={files.retry}>
            {tr('tasks.retry')}
          </button>
          {files.pending.size > 0 && (
            <>
              <button
                className="btn small"
                onClick={() =>
                  navigator.clipboard.writeText(
                    files.items
                      .filter((i) => files.pending.has(i.name))
                      .map((i) => ('body' in i ? noteMarkdown(i) : taskMarkdown(i)))
                      .join('\n\n'),
                  )
                }
              >
                {tr('tasks.copyEdits')}
              </button>
              <button
                className="btn small"
                onClick={() => {
                  if (window.confirm(tr('tasks.discardUnsavedEditsAndRead'))) files.discard()
                }}
              >
                {tr('tasks.reload')}
              </button>
            </>
          )}
        </div>
      )}
      {!!files.invalid.length && (
        <p className="ftProblem">
          {tr('tasks.couldNotParse')} {files.invalid.join(', ')}.{' '}
          {tr('tasks.theseFilesWereLeftUntouched')}
        </p>
      )}
    </>
  )
}
export function Handoffs({ ctx }: { ctx: Ctx }) {
  const d = useDialog()
  const ids = new Set([ctx.a.id, ...ctx.terminals.list.filter((x) => !x.ended).map((x) => x.agent)])
  for (const x of ctx.outside.list) if (x.agent && !x.copy) ids.add(x.agent)
  return (
    <>
      {[...ids].map((id) => (
        <Watch key={id} ctx={ctx} id={id} />
      ))}
      {d && <Picker key={[d.id, d.view, d.run?.id, d.note, d.task].join()} ctx={ctx} d={d} />}
    </>
  )
}
function Watch({ ctx, id }: { ctx: Ctx; id: string }) {
  useLatestNotes(ctx, id)
  return null
}
function NoteRow({
  w,
  h,
  task,
  run,
  library,
}: {
  w: Work
  h: Handoff
  task?: Task
  run?: Run
  library?: boolean
}) {
  const { t: tr } = useI18n()
  const { id, ctx, sources, notes, tasks } = w
  const source = resolve(sources, h.run)
  const preview = notes.get(h.name) ? undefined : h
  const choice = { id, note: h.name, task: task?.name, preview }
  const read = (raw = false) => dialog({ ...choice, view: 'read', run, raw })
  const path = task && taskPath(tasks, task)
  const keep = () => notes.put({ ...h, linked: toggle(h.linked, ref(run!)) }, true)
  return (
    <article className="ftNote">
      <div className="ftNoteTop">
        <button
          className="ftName"
          disabled={!source}
          title={source ? tr('tasks.openSourceSession') : tr('tasks.sourceSessionUnavailable')}
          onClick={() => openSource(ctx, source)}
        >
          {source?.title || h.run.title} {source && <ArrowUpRight />}
        </button>
        <button className="btn small ftLaunch" onClick={() => dialog({ ...choice, view: 'launch' })}>
          <Play />
          {tr('tasks.newRun')}
        </button>
      </div>
      <button
        className="ftNoteFile"
        title={preview ? tr('tasks.latestCompact') : notes.path + '/' + h.name}
        onClick={() => read(true)}
      >
        {names[h.run.client]} ·{' '}
        {preview ? (
          tr('tasks.latestCompact')
        ) : (
          <code>
            {h.run.client}-{h.run.key?.slice(0, 8)}….md
          </code>
        )}{' '}
        ·{' '}
        {new Date(h.saved).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}
      </button>
      <button className="ftExcerpt" onClick={() => read()}>
        <span>{h.body}</span>
        <ChevronRight />
      </button>
      {library &&
        tasks.items
          .filter((x) => belongsToTask(h, x, taskPath(tasks, x)))
          .map((x) => (
            <button
              key={x.name}
              className="ftText"
              onClick={() => {
                close()
                ctx.openTasks(id, 'details/' + x.name)
              }}
            >
              {title(x)} <ArrowUpRight />
            </button>
          ))}
      {library && task && path && (
        <button className="ftText ftRemove" onClick={() => notes.put(toggleTask(h, task, path), true)}>
          {belongsToTask(h, task, path) ? tr('tasks.removeFromTask') : tr('tasks.addToTask')}
        </button>
      )}
      {run && (
        <button className="ftText" onClick={keep}>
          <Link2 />
          {h.linked.includes(ref(run)) ? tr('tasks.removeFromRun') : tr('tasks.keepWithThisRun')}
        </button>
      )}
    </article>
  )
}
export function TaskNotes({ w, task }: { w: Work; task: Task }) {
  const { t: tr } = useI18n()
  const { id, notes } = w
  const all = useSessionNotes(w, task)
  return (
    <section className="ftSection">
      <div className="ftBetween">
        <h3>
          <ArrowRightLeft /> {tr('tasks.handoffs')} <small>{all.length}</small>
        </h3>
        <button className="ftText" onClick={() => dialog({ id, task: task.name, view: 'generate' })}>
          <Plus />
          {tr('tasks.generateHandoff')}
        </button>
      </div>
      <FileProblem files={notes} />
      {!all.length && <small>{tr('tasks.saveASessionSummaryHere')}</small>}
      {all.map((h) => (
        <NoteRow key={h.name} w={w} h={h} task={task} />
      ))}
      <button className="ftText" onClick={() => dialog({ id, task: task.name, view: 'library' })}>
        {tr('tasks.allProjectHandoffs')} <ChevronRight />
      </button>
    </section>
  )
}
function Picker({ ctx, d }: { ctx: Ctx; d: Choice }) {
  const { t: tr } = useI18n()
  const { id, view } = d
  const w = useWork(ctx, id)
  const { tasks, notes, location, sources } = w
  const run = view === 'run' && d.run ? (resolve(sources, d.run) ?? d.run) : d.run
  const t = tasks.get(d.task),
    h = notes.get(d.note) ?? d.preview
  const handoffs = useSessionNotes(w, view === 'library' ? 'library' : view === 'run' ? run : undefined)
  const [q, search] = useState(''),
    [body, edit] = useState(''),
    [sequence, seq] = useState(0),
    [loading, wait] = useState(view === 'compose'),
    [raw, show] = useState(!!d.raw)
  const [problem, fail] = useState('')
  const current = run && notes.get(stable(run))
  const [opened] = useState(current?.saved)
  useEffect(() => {
    if (view !== 'compose' || !run) return
    if (d.note && h) {
      seq(h.sequence)
      edit(h.body)
      wait(false)
      return
    }
    let live = true
    void transcript(run, 0, () => !live)
      .then(
        (rows) => {
          if (!live) return
          const result = summary(rows)
          seq(result?.sequence ?? 0)
          edit(draft(rows) || current?.body || '')
          if (!rows.length) fail(tr('tasks.noReadableConversationWriteA'))
        },
        () => {
          if (live) {
            edit(current?.body || '')
            fail(tr('tasks.noReadableConversationWriteA'))
          }
        },
      )
      .finally(() => {
        if (live) wait(false)
      })
    return () => {
      live = false
    }
  }, [])
  const match = (...values: string[]) => values.join(' ').toLowerCase().includes(q.toLowerCase())
  const candidates = sources
    .filter((s) => match(s.title, s.key || s.id, names[s.client]))
    .sort(
      (a, b) =>
        Number(!!t?.runs.some((r) => sameSession(r, b))) -
        Number(!!t?.runs.some((r) => sameSession(r, a))),
    )
  const available = handoffs
    .filter(
      (x) =>
        !q ||
        match(
          x.run.title,
          resolve(sources, x.run)?.title ?? '',
          x.name,
          x.body,
          ...x.tasks,
          ...tasks.items.filter((t) => belongsToTask(x, t, taskPath(tasks, t))).map(title),
        ),
    )
    .sort((a, b) => b.saved - a.saved)
  const ready = notes.loaded && location && (location.mode === 'off' || tasks.loaded)
  const choose = (r: Run) =>
    dialog({ ...d, view: 'compose', run: reference(r), note: undefined, preview: undefined })
  const path = t && taskPath(tasks, t)
  const linked = h && tasks.items.filter((x) => belongsToTask(h, x, taskPath(tasks, x)))
  const eligible = linked?.filter((x) => !completed(x, tasks.columns) && !tasks.blocked(x).length)
  const selected = t ?? (eligible?.length === 1 ? eligible[0] : undefined)
  const project = ctx.db.agents.find((a) => a.id === id)
  const source = h && resolve(sources, h.run)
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
    const prompt = [
      task &&
        [
          task.title,
          task.description,
          ...task.checks.map((c) => '- [' + (c.ok ? 'x' : ' ') + '] ' + c.text),
          location.mode === 'project' && tr('tasks.taskFile') + ': .tasks/' + task.name,
        ]
          .filter(Boolean)
          .join('\n'),
      h &&
        tr('tasks.handoffFrom') +
          ' ' +
          h.run.title +
          ' (' +
          names[h.run.client] +
          ')\n' +
          tr('tasks.useAsReferenceVerifyCurrent') +
          '\n\n' +
          h.body,
    ]
      .filter(Boolean)
      .join('\n\n')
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
          prompt,
          source: [
            project.name,
            task && title(task),
            h &&
              tr('tasks.handoff') +
                ' · ' +
                h.run.title +
                ' · ' +
                (notes.get(h.name) ? h.name : tr('tasks.latestCompact')),
          ]
            .filter(Boolean)
            .join('  /  '),
          started(next, client) {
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
                  runs: [r, ...old.runs],
                },
                true,
              )
            const note = notes.get(h?.name) ?? d.preview
            if (note) {
              const paths =
                old && d.preview ? unique([...note.tasks, taskPath(tasks, old)]) : note.tasks
              notes.put({ ...note, tasks: paths, used: unique([...note.used, ref(r)]) }, true)
            }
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
    library: tr('tasks.handoffs'),
    generate: tr('tasks.generateHandoff'),
    compose: current ? tr('tasks.updateHandoff') : tr('tasks.createHandoff'),
    read: tr('tasks.handoff'),
    link: tr('tasks.linkARun'),
    run: tr('tasks.sessionHandoffs'),
    connect: tr('tasks.keepWithOtherRuns'),
    assign: tr('tasks.saveWithATask'),
    launch: tr('tasks.newRun'),
  }
  return (
    <Modal title={labels[view]} close={close} name="ftModal">
      <FileProblem files={notes} />
      <FileProblem files={tasks} />
      {w.historyError && <small>{tr('tasks.earlierSessionsCouldNotBe')}</small>}
      {problem && <p role="alert">{problem}</p>}
      {t && <strong>{title(t)}</strong>}
      {view === 'run' && run && (
        <>
          <strong>{run.title}</strong>
          <p>{tr('tasks.aHandoffIsAMarkdown')}</p>
          <div className="ftActions">
            <button
              className="btn primary"
              disabled={!run.key || !notes.loaded}
              onClick={() => choose(run)}
            >
              {current ? tr('tasks.updateHandoff') : tr('tasks.handOffThisRun')}
            </button>
            <button className="btn" onClick={() => dialog({ ...d, run, view: 'library' })}>
              {tr('tasks.chooseAHandoff')}
            </button>
            {location?.mode !== 'off' && (
              <button className="btn" onClick={() => dialog({ ...d, run, view: 'assign' })}>
                {tr('tasks.linkTask')}
              </button>
            )}
          </div>
          {!run.key && <small>{tr('tasks.theClientHasnTReported')}</small>}
          {tasks.items
            .filter((x) => x.runs.some((r) => sameRun(run, r)))
            .map((x) => (
              <button
                key={x.name}
                className="ftText"
                onClick={() => {
                  close()
                  ctx.openTasks(id, 'details/' + x.name)
                }}
              >
                {title(x)} <ArrowUpRight />
              </button>
            ))}
          {handoffs
            .filter(
              (x) => x.name === stable(run) || x.linked.includes(ref(run)) || x.used.includes(ref(run)),
            )
            .map((x) => (
              <NoteRow key={x.name} w={w} h={x} run={run} />
            ))}
        </>
      )}
      {view === 'library' && (
        <>
          <p>{tr('tasks.oneCurrentMarkdownFilePer')}</p>
          <div className="ftBetween">
            <code className="cut" title={notes.path}>
              {notes.path}
            </code>
            <button className="btn small" onClick={() => dialog({ ...d, view: 'generate' })}>
              <Plus /> {tr('tasks.generateHandoff')}
            </button>
          </div>
        </>
      )}
      {view === 'generate' && <p>{tr('tasks.chooseASourceSessionGenerating')}</p>}
      {['link', 'generate', 'library', 'connect', 'assign'].includes(view) && (
        <label className="ftSearch">
          <Search />
          <input
            type="search"
            placeholder={
              view === 'library'
                ? tr('tasks.searchHandoffs')
                : view === 'assign'
                  ? tr('tasks.searchTasks')
                  : tr('tasks.searchSessionsAndRuns')
            }
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      )}
      {view === 'library' && (
        <>
          {available.map((x) => (
            <NoteRow library key={x.name} w={w} h={x} task={t} run={run} />
          ))}
          {!available.length && (
            <p>{q ? tr('tasks.noMatchingHandoffs') : tr('tasks.noHandoffsYetGenerateOne')}</p>
          )}
        </>
      )}
      {view === 'connect' && <p>{tr('tasks.forAnExistingSessionCopy')}</p>}
      {['link', 'connect', 'generate'].includes(view) && (
        <>
          {candidates.slice(0, 100).map((s) => {
            const existing = notes.get(stable(s)),
              included = t?.runs.some((r) => sameRun(r, s))
            const kept = h?.linked.includes(ref(s))
            return (
              <div key={ref(s)} className="ftPick">
                <SquareTerminal />
                <div>
                  <b>{s.title}</b>
                  <small>
                    {names[s.client]} · {s.key || s.id} {included ? ' · ' + tr('tasks.linkedRun') : ''}
                  </small>
                </div>
                {view === 'link' && t ? (
                  <button
                    className="btn small"
                    onClick={() =>
                      tasks.put(
                        {
                          ...t,
                          runs: included
                            ? t.runs.filter((r) => !sameRun(s, r))
                            : [reference(s), ...t.runs],
                        },
                        true,
                      )
                    }
                  >
                    {included ? tr('tasks.unlink') : tr('tasks.linkRun')}
                  </button>
                ) : view === 'connect' && h ? (
                  <div className="ftActions">
                    <button
                      className="btn small"
                      onClick={() => notes.put({ ...h, linked: toggle(h.linked, ref(s)) }, true)}
                    >
                      {kept ? tr('tasks.remove') : tr('tasks.keepWithRun')}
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
                ) : (
                  <div className="ftActions">
                    {existing && t && path && !belongsToTask(existing, t, path) && (
                      <button
                        className="btn small"
                        onClick={() => notes.put(toggleTask(existing, t, path), true)}
                      >
                        {tr('tasks.addToTask')}
                      </button>
                    )}
                    <button
                      className="btn small"
                      disabled={!s.key || !notes.loaded}
                      onClick={() => choose(s)}
                    >
                      {!s.key
                        ? tr('tasks.waitingForId')
                        : existing
                          ? tr('tasks.update')
                          : tr('tasks.generate')}
                    </button>
                  </div>
                )}
              </div>
            )
          })}
          {!candidates.length && <p>{tr('tasks.noMatchingSessionsStartA')}</p>}
          {candidates.length > 100 && <small>{tr('tasks.showingSessionsSearchToNarrow')}</small>}
        </>
      )}
      {view === 'assign' && (
        <>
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
            .filter((x) => match(title(x)))
            .map((x) => {
              const p = taskPath(tasks, x),
                kept = h ? belongsToTask(h, x, p) : run && x.runs.some((r) => sameRun(run, r))
              return (
                <div className="ftPick" key={x.name}>
                  <FileText />
                  <div>{title(x)}</div>
                  <button
                    className="btn small"
                    onClick={() => {
                      if (h) notes.put(toggleTask(h, x, p), true)
                      else if (run)
                        tasks.put(
                          {
                            ...x,
                            runs: kept
                              ? x.runs.filter((r) => !sameRun(run, r))
                              : [reference(run), ...x.runs],
                          },
                          true,
                        )
                    }}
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
      {view === 'compose' && run && (
        <>
          <b>{run.title}</b>
          <small>
            {names[run.client]} · {stable(run)}
          </small>
          <p>{tr('tasks.checkTheSummaryForPrivate')}</p>
          <textarea
            aria-label={tr('tasks.handoffSummary')}
            rows={12}
            value={body}
            onChange={(e) => edit(e.target.value)}
            disabled={loading}
            placeholder={
              loading ? tr('tasks.readingConversation') : tr('tasks.whatShouldTheNextSession')
            }
          />
          <div className="formEnd">
            <button className="btn" onClick={close}>
              {tr('tasks.cancel')}
            </button>
            <button
              className="btn primary"
              disabled={!ready || !body.trim() || loading}
              onClick={() => {
                if (current?.saved !== opened) {
                  fail(tr('tasks.summaryChanged'))
                  return
                }
                const name = stable(run)
                const original = current ?? d.preview
                notes.put(
                  {
                    ...original,
                    name,
                    body: body.trim(),
                    sequence: Math.max(sequence, current?.sequence ?? 0),
                    run: reference(run),
                    tasks: unique([...(original?.tasks ?? []), ...(path ? [path] : [])]),
                    saved: Date.now(),
                    linked: original?.linked ?? [],
                    used: original?.used ?? [],
                  },
                  true,
                )
                dialog({ ...d, view: 'read', note: name, run: undefined, preview: undefined })
              }}
            >
              <Check />
              {current ? tr('tasks.updateHandoff') : tr('tasks.saveHandoff')}
            </button>
          </div>
        </>
      )}
      {view === 'read' && h && (
        <>
          <button className="ftText" disabled={!source} onClick={() => openSource(ctx, source)}>
            {source?.title || h.run.title}
            <ArrowUpRight />
          </button>
          <small>
            {names[h.run.client]} · {notes.get(h.name) ? h.name : tr('tasks.latestCompact')} ·{' '}
            {new Date(h.saved).toLocaleString()}
          </small>
          <div className="ftActions">
            <button className="btn small" onClick={() => show(!raw)}>
              {raw ? tr('tasks.summary') : 'Markdown'}
            </button>
            <button className="btn small" onClick={() => dialog({ ...d, view: 'compose', run: h.run })}>
              {tr('tasks.edit')}
            </button>
            <button className="btn small" onClick={() => ctx.copy(h.body)}>
              <Copy />
              {tr('tasks.copySummary')}
            </button>
          </div>
          <pre className="ftRaw">{raw ? noteMarkdown(h) : h.body}</pre>
          {linked?.map((x) => (
            <button
              key={x.name}
              className="ftText"
              onClick={() => {
                close()
                ctx.openTasks(id, 'details/' + x.name)
              }}
            >
              {title(x)}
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
          {run && <p>{tr('tasks.forAnExistingSessionCopy')}</p>}
          <div className="formEnd">
            <button className="btn" onClick={() => dialog({ ...d, view: 'library' })}>
              {tr('tasks.allHandoffs')}
            </button>
            <button className="btn primary" onClick={() => dialog({ ...d, view: 'launch' })}>
              <Play />
              {tr('tasks.newRun')}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
