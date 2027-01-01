import { clients } from '@fledgent/contracts'
import { Square, SquareCheck } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { Logo } from '../../components/Logo'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { LibraryControls, Results, useLibrary } from './Library'
import {
  originOf,
  ref,
  runOrigins,
  sameSession,
  stable,
  type Handoff,
  type Run,
  type Source,
  type Task,
} from './model'
import { active, close, status, type Work } from './work'

export type RunListProps = {
  w: Work
  mode: 'link' | 'generate' | 'connect'
  task?: Task
  note?: Handoff
  /** The files of the runs with a handoff, saved or not. */
  kept?: ReadonlySet<string>
  /** The filters, when they have to outlast this list. */
  library?: ReturnType<typeof useLibrary>
  /** Leaves out the runs of this session. */
  except?: Run
  actions: (source: Source, linked: boolean) => ReactNode
}

export function RunLibrary({
  title,
  children,
  ...list
}: RunListProps & { title: string; children: ReactNode }) {
  return (
    <Modal title={title} close={close} name="ftModal ftLibrary ftRunLibrary">
      {children}
      <RunList {...list} />
    </Modal>
  )
}

// What works comes first, then what waits for an answer. The rest is in order of time.
const busy = (s: Source) => ['waiting', 'starting', 'working'].indexOf(status(s))

/** The runs of a project with their filters. */
export function RunList({ w, mode, task, note, kept, library: given, except, actions }: RunListProps) {
  const { t, fmt } = useI18n()
  const { sources, historyLoading } = w
  const generating = mode === 'generate'
  const preferTask = generating && !!task
  const own = useLibrary(preferTask ? 'task' : 'working')
  const library = given ?? own
  const { query, filter, offset, change, filtered } = library
  const { client, origins, days, sort, scope, kind } = filter
  const labels = {
    here: t('terminals.inApp'),
    outside: t('terminals.otherWindows'),
    history: t('search.group_earlier'),
  }
  // A resumed session can have several runs. A link always targets the exact run.
  const linked = useMemo(
    () => new Set(mode === 'connect' ? note?.linked : task?.runs.map(ref)),
    [mode, note?.linked, task?.runs],
  )
  const marked = (s: Source) => (generating ? !!kept?.has(stable(s)) : linked.has(ref(s)))
  const { matches, totals } = useMemo(() => {
    const totals = { here: 0, outside: 0, history: 0 }
    const since = Date.now() - Number(days) * 86400000
    const needle = query.toLowerCase()
    const found = sources.filter((s) => {
      if ((except && sameSession(s, except)) || (client && s.client !== client)) return false
      if (days && s.at < since) return false
      if (scope && active(s) !== (scope === 'active')) return false
      if (
        needle &&
        ![s.title, s.key, s.id, names[s.client], s.terminal?.memberName, s.stored?.memberName].some(
          (value) => value?.toLowerCase().includes(needle),
        )
      )
        return false
      // Keep the other sources' counts visible while choosing more than one.
      const origin = originOf(s)
      totals[origin]++
      return !origins.length || origins.includes(origin)
    })
    const sessions = new Set(task?.runs.map(stable).filter(Boolean))
    const priority = (s: Source) => Number(linked.has(ref(s)) || sessions.has(stable(s)))
    found.sort(
      (a, b) =>
        (sort === 'task' && priority(b) - priority(a)) ||
        (sort !== 'new' && sort !== 'old' && busy(b) - busy(a)) ||
        (sort === 'old' ? a.at - b.at : b.at - a.at),
    )
    return { matches: found, totals }
  }, [sources, except, client, origins, days, scope, query, sort, linked, task?.runs])
  const from = useMemo(() => [...new Set(sources.map((s) => s.client))], [sources])
  const count = matches.reduce((n, s) => n + Number(marked(s)), 0)
  const results = kind === 'all' ? matches : matches.filter((s) => marked(s) === (kind === 'linked'))
  const kinds = [
    ['all', t('preview.all'), matches.length],
    ['linked', t(generating ? 'tasks.withHandoff' : 'tasks.linkedRuns'), count],
    ['unlinked', t(generating ? 'tasks.withoutHandoff' : 'tasks.unlinkedRuns'), matches.length - count],
  ] as const
  return (
    <>
      <LibraryControls
        library={library}
        from={from}
        placeholder={t('tasks.searchSessionsAndRuns')}
        dateLabel={t('tasks.runDate')}
        sortLabel={t('tasks.sortRuns')}
        kinds={kinds}
        action={
          <div className="picks" role="group" aria-label={t('tasks.sessionSources')}>
            {runOrigins.map((origin) => {
              const selected = origins.includes(origin)
              const pending = historyLoading || (origin === 'outside' && !w.ctx.outside.ready)
              return (
                <button
                  type="button"
                  key={origin}
                  aria-label={labels[origin]}
                  aria-description={
                    pending ? t('common.reading') : t('common.sessions', { count: totals[origin] })
                  }
                  aria-pressed={selected}
                  onClick={() =>
                    change({
                      origins: selected ? origins.filter((x) => x !== origin) : [...origins, origin],
                    })
                  }
                >
                  {selected ? <SquareCheck /> : <Square />}
                  {labels[origin]}
                  <em>{pending ? '…' : fmt.number(totals[origin])}</em>
                </button>
              )
            })}
          </div>
        }
        orders={[
          ...(preferTask ? ([['task', t('tasks.taskRunsFirst')]] as const) : []),
          ['working', t('tasks.workingFirst')],
        ]}
      >
        <select
          aria-label={t('tasks.runStatus')}
          value={scope}
          onChange={(e) => change({ scope: e.target.value })}
        >
          <option value="">{t('tasks.allStatuses')}</option>
          <option value="active">{t('tasks.activeRuns')}</option>
          <option value="finished">{t('tasks.finished')}</option>
        </select>
      </LibraryControls>
      <Results<Source>
        key={JSON.stringify([query, filter])}
        items={results}
        itemKey={ref}
        estimate={76}
        initial={offset.current}
        remember={(top) => {
          offset.current = top
        }}
        empty={
          historyLoading
            ? t('common.reading')
            : filtered
              ? t('tasks.noMatchingRuns')
              : t('tasks.noMatchingSessionsStartA')
        }
        row={(s) => {
          const mood = status(s)
          const member = s.terminal?.memberName ?? s.stored?.memberName
          const key = s.key || s.id
          const included = linked.has(ref(s))
          return (
            <article className="ftRunOption" data-linked={included || undefined}>
              <div className="ftLibraryIcon">
                <Logo index={clients.indexOf(s.client)} />
              </div>
              <div>
                <b title={s.title}>{s.title}</b>
                <small>
                  <span>
                    {member && member + ' · '}
                    {names[s.client]}
                  </span>
                  <span>{labels[originOf(s)]}</span>
                  <span title={fmt.time(s.at)}>{fmt.moment(s.at)}</span>
                  <span data-mood={mood}>
                    {mood === 'ended'
                      ? t('tasks.finished')
                      : mood === 'waiting'
                        ? t('tasks.needsYou')
                        : t(`terminals.mood_${mood === 'unknown' ? 'open' : mood}`)}
                  </span>
                  <code title={key}>{key.slice(0, 8)}</code>
                  {generating && included && <span>{t('tasks.linkedRun')}</span>}
                </small>
              </div>
              {actions(s, included)}
            </article>
          )
        }}
      />
      <div className="ftLibraryFoot">
        <small role="status">
          {historyLoading ? t('common.reading') : t('common.sessions', { count: results.length })}
        </small>
      </div>
    </>
  )
}
