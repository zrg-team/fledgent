import { Archive, FolderOpen, Forward, SquareTerminal } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { LibraryControls, Results, useLibrary } from './Library'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { useSessionNotes } from './compacts'
import {
  belongsToTask,
  ref,
  resolve,
  sameSession,
  stable,
  taskId,
  type Handoff,
  type Run,
  type Source,
  type Task,
} from './model'
import { RunList } from './RunLibrary'
import { taskPath, type Folder } from './store'
import { close, type Work } from './work'

export type LibraryRow = { links: Task[]; excerpt?: ReactNode }
type Entry = { note: Handoff; saved: boolean; links: Task[]; match?: number }
type Row = (note: Handoff, props: LibraryRow) => ReactNode

// Each task can link to a handoff explicitly or through a run. Index both once,
// so searching many summaries doesn't walk the whole board for each one.
function taskLinks(tasks: Folder<'tasks'>) {
  const files = new Map<string, Task>()
  const sessions = new Map<string, Task[]>()
  for (const task of tasks.items) {
    files.set(taskPath(tasks, task), task)
    for (const run of task.runs) {
      const id = stable(run) || ref(run)
      if (!sessions.has(id)) sessions.set(id, [])
      sessions.get(id)!.push(task)
    }
  }
  return (h: Handoff) => {
    const found = new Set<Task>()
    for (const path of h.tasks) {
      const task = files.get(path)
      if (task) found.add(task)
    }
    for (const id of [h.name, ref(h.run)])
      for (const task of sessions.get(id) ?? [])
        if (belongsToTask(h, task, taskPath(tasks, task))) found.add(task)
    return [...found]
  }
}

const noteKey = (entry: Entry) => entry.note.name
/**
 * Where a handoff comes from: the store with those that are there already, or a run that gets one now.
 * Every place that hands work on asks here, so both ways are always open.
 */
export function HandoffLibrary({
  w,
  title,
  task,
  status,
  except,
  dismiss = close,
  generate,
  use,
  useLabel,
  row,
  children,
}: {
  w: Work
  title: string
  task?: Task
  status: ReactNode
  /** Leaves out what comes from this session. */
  except?: Run
  dismiss?: () => void
  /** Drafts one from this run. It can have one already. */
  generate: (run: Source, note?: Handoff) => void
  /** Goes on with the handoff that a run has already. */
  use: (note: Handoff) => void
  useLabel: string
  row: Row
  /** What is open instead: one handoff to read, or a draft. */
  children: ReactNode
}) {
  const { t } = useI18n()
  const { notes, tasks, sources } = w
  const { items: all, loading } = useSessionNotes(w, 'library')
  const items = useMemo(
    () => (except ? all.filter((h) => !sameSession(h.run, except)) : all),
    [all, except],
  )
  const [from, show] = useState<'store' | 'run'>('store')
  const library = useLibrary(task ? 'task' : 'new'),
    runs = useLibrary(task ? 'task' : 'working')
  const { query, filter, offset, change, filtered } = library
  const { client, days, scope: link, sort, kind } = filter
  const saved = useMemo(() => new Set(notes.items.map((h) => h.name)), [notes.items])
  const links = useMemo(() => taskLinks(tasks), [tasks, tasks.items, tasks.path])
  const entries = useMemo(
    () =>
      items.map((note) => ({
        note,
        saved: saved.has(note.name),
        links: links(note),
      })),
    [items, saved, links],
  )
  const matches = useMemo(() => {
    const since = Date.now() - Number(days) * 86400000
    const pattern = query && new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    const found: Entry[] = []
    for (const entry of entries) {
      const { note: h, links } = entry
      if (client && h.run.client !== client) continue
      if (days && h.saved < since) continue
      if (link === 'current' && (!task || !links.includes(task))) continue
      if (link === 'linked' && !links.length) continue
      if (link === 'unlinked' && links.length) continue
      if (pattern) {
        const index = h.body.search(pattern)
        if (index !== -1) {
          found.push({ ...entry, match: index })
          continue
        }
        const title = resolve(sources, h.run)?.title ?? ''
        if (
          ![title, h.run.title, names[h.run.client], h.name, ...h.tasks].some((s) => pattern.test(s)) &&
          !links.some((x) => pattern.test('#' + taskId(x.name) + ' · ' + x.title))
        )
          continue
      }
      found.push(entry)
    }
    const own = (entry: Entry) => Number(!!task && entry.links.includes(task))
    return found.sort(
      (a, b) =>
        (sort === 'task' && own(b) - own(a)) ||
        (sort === 'old' ? a.note.saved - b.note.saved : b.note.saved - a.note.saved),
    )
  }, [entries, sources, task, client, days, link, sort, query])
  const results = useMemo(
    () => (kind === 'all' ? matches : matches.filter((x) => x.saved === (kind === 'saved'))),
    [matches, kind],
  )
  const savedCount = matches.reduce((n, x) => n + Number(x.saved), 0)
  const kinds = [
    ['all', t('preview.all'), matches.length],
    ['auto', t('tasks.automatic'), matches.length - savedCount, t('tasks.oneCurrentMarkdownFilePer')],
    ['saved', t('tasks.savedHandoff'), savedCount],
  ] as const
  const writers = useMemo(() => [...new Set(items.map((h) => h.run.client))], [items])
  const bySession = useMemo(() => new Map(items.map((h) => [h.name, h])), [items])
  const kept = useMemo(() => new Set(bySession.keys()), [bySession])
  // Keep the filters and cursor while the same dialog shows the selected document.
  if (children) return children
  const ways = [
    ['store', t('tasks.fromStore'), Archive],
    ['run', t('tasks.fromRun'), SquareTerminal],
  ] as const
  const store = (
    <>
      <LibraryControls
        library={library}
        from={writers}
        placeholder={t('tasks.searchHandoffs')}
        dateLabel={t('tasks.handoffDate')}
        sortLabel={t('tasks.sortHandoffs')}
        kinds={kinds}
        orders={task && [['task', t('tasks.thisTaskFirst')]]}
      >
        {w.location?.mode !== 'off' && (
          <select
            aria-label={t('tasks.linkedTasks')}
            value={link}
            onChange={(e) => change({ scope: e.target.value })}
          >
            <option value="">{t('tasks.allTasks')}</option>
            {task && <option value="current">{t('tasks.thisTask')}</option>}
            <option value="linked">{t('tasks.linkedToTask')}</option>
            <option value="unlinked">{t('tasks.noLinkedTask')}</option>
          </select>
        )}
      </LibraryControls>
      <Results
        key={JSON.stringify([query, filter])}
        items={results}
        itemKey={noteKey}
        row={({ note, links, match }) => {
          const length = query.length
          const body = note.body
          const excerpt =
            match === undefined ? undefined : (
              <>
                {match > 34 && '…'}
                {body.slice(Math.max(0, match - 34), match)}
                <mark>{body.slice(match, match + length)}</mark>
                {body.slice(match + length, match + length + 250)}
              </>
            )
          return row(note, { links, excerpt })
        }}
        initial={offset.current}
        remember={(top) => {
          offset.current = top
        }}
        empty={
          loading
            ? t('common.reading')
            : t(filtered ? 'tasks.noMatchingHandoffs' : 'tasks.noHandoffsYetGenerateOne')
        }
      />
      <div className="ftLibraryFoot">
        <FolderOpen />
        <code className="cut" title={notes.path}>
          {notes.path}
        </code>
        <small role="status">
          {loading ? t('common.reading') : t('tasks.handoffCount', { count: results.length })}
        </small>
      </div>
    </>
  )
  return (
    <Modal title={title} close={dismiss} name="ftModal ftLibrary" instead>
      {status}
      <div className="ftTabs ftSources" role="group" aria-label={t('tasks.handoffFrom')}>
        {ways.map(([id, label, Icon]) => (
          <button key={id} aria-pressed={from === id} onClick={() => show(id)}>
            <Icon /> {label}
          </button>
        ))}
      </div>
      {from === 'store' ? (
        store
      ) : (
        <>
          <p>{t('tasks.chooseASourceSessionGenerating')}</p>
          <RunList
            w={w}
            mode="generate"
            task={task}
            kept={kept}
            library={runs}
            except={except}
            actions={(s) => {
              const note = bySession.get(stable(s))
              return (
                <div className="ftActions">
                  <button
                    className="btn small"
                    disabled={!s.key || !notes.loaded}
                    onClick={() => generate(s, note)}
                  >
                    {!s.key ? t('tasks.waitingForId') : t(note ? 'tasks.regenerate' : 'tasks.generate')}
                  </button>
                  {note && (
                    <button className="btn small ftLaunch" onClick={() => use(note)}>
                      <Forward /> {useLabel}
                    </button>
                  )}
                </div>
              )
            }}
          />
        </>
      )}
    </Modal>
  )
}
