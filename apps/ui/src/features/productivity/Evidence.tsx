import { CheckCircle2, Circle, CircleDashed, CirclePause, Search } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'
import { PageControls, usePage } from './PageControls'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import type { AppCtx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { namesOf } from '../../lib/clients'
import { owner, taskId } from '../tasks/model'
import { results, slices, type Outcome, type Slice } from './outcomes'

export type Selection = { title: string; rows: Outcome[]; slice: Slice }
export type Inspect = (selection: Selection) => void

export function Evidence({
  ctx,
  selection,
  close,
}: {
  ctx: AppCtx
  selection: Selection
  close: () => void
}) {
  const { t, fmt } = useI18n()
  const { title, rows } = selection
  const [slice, choose] = useState(selection.slice)
  const [text, search] = useState('')
  const projects = useMemo(() => new Map(ctx.db.agents.map((a) => [a.id, a.name])), [ctx.db.agents])
  const sum = useMemo(() => results(rows), [rows])
  const counts: Record<Slice, number> = {
    all: sum.total,
    solved: sum.solved,
    working: sum.working,
    todo: sum.total - sum.solved - sum.working,
    single: sum.single,
    repeat: sum.linked - sum.single,
    complete: sum.complete,
    gaps: sum.lists - sum.complete,
    missing: sum.solved - sum.lists,
    blocked: sum.blocked,
    shared: sum.shared,
  }
  const labels: Record<Slice, string> = {
    all: t('app.page_tasks'),
    solved: t('productivity.solved'),
    working: t('tasks.progress'),
    todo: t('tasks.todo'),
    single: t('productivity.single'),
    repeat: t('productivity.repeat'),
    complete: t('productivity.allChecked'),
    gaps: t('productivity.unchecked'),
    missing: t('productivity.missing'),
    blocked: t('tasks.blocked'),
    shared: t('productivity.shared'),
  }
  const query = useDeferredValue(text.trim().toLowerCase())
  const hits = useMemo(
    () =>
      !query && slice === 'all'
        ? rows
        : rows.filter(
            (r) =>
              slices[slice](r) &&
              (!query ||
                [
                  r.title,
                  r.name,
                  '#' + taskId(r.name),
                  projects.get(r.project),
                  ...r.owners,
                  ...namesOf(r.clients),
                ]
                  .join(' ')
                  .toLowerCase()
                  .includes(query)),
          ),
    [rows, slice, query, projects],
  )
  const page = usePage(hits)
  return (
    <DetailsPanel of={title} name="prodEvidence" close={close}>
      <div className="eyeline">{t('app.page_productivity')}</div>
      <h2>{title}</h2>
      <div className="prodSummary">
        <strong>
          {fmt.number(sum.solved)} / {fmt.number(sum.total)}
        </strong>
        <span>
          {t('productivity.solved')} · {fmt.percent(sum.solved / sum.total)}
        </span>
        <div className="prodTrack" aria-hidden="true">
          <i data-stage="solved" style={{ flex: sum.solved }} />
          <i data-stage="working" style={{ flex: sum.working }} />
          <i style={{ flex: sum.total - sum.working - sum.solved }} />
        </div>
      </div>
      <section>
        <select
          aria-label={t('tasks.status')}
          value={slice}
          onChange={(e) => {
            choose(e.target.value as Slice)
          }}
        >
          {(Object.keys(labels) as Slice[]).map((id) => (
            <option key={id} value={id}>
              {labels[id]} ({fmt.number(counts[id])})
            </option>
          ))}
        </select>
        <label className="prodSearch">
          <Search />
          <input
            type="search"
            placeholder={t('productivity.search')}
            aria-label={t('productivity.search')}
            value={text}
            onChange={(e) => {
              search(e.target.value)
            }}
          />
        </label>
      </section>
      <section>
        {!hits.length && <p>{t('productivity.noTasks')}</p>}
        <PageControls page={page} />
        {page.items.map((r) => {
          const Icon = r.blocked
            ? CirclePause
            : r.stage === 'done'
              ? CheckCircle2
              : r.stage === 'in-progress'
                ? CircleDashed
                : Circle
          const state = r.blocked
            ? labels.blocked
            : r.stage === 'done'
              ? t('tasks.Done')
              : r.stage === 'in-progress'
                ? labels.working
                : labels.todo
          const assignees = r.owners.map((o) => owner(o, t))
          return (
            <button
              className="prodTask"
              data-tip={t('productivity.openTask')}
              key={r.project + '/' + r.name}
              data-alert={r.blocked || slices.gaps(r)}
              data-done={r.stage === 'done'}
              onClick={() => ctx.openTasks(r.project, 'details/' + r.name)}
            >
              <Icon aria-label={state} />
              <span>
                <small>
                  {projects.get(r.project)} · #{taskId(r.name)} · {state}
                </small>
                <b>{r.title}</b>
                <small>{[...new Set([...namesOf(r.clients), ...assignees])].join(' · ')}</small>
                <small>
                  {t('tasks.runs')} {fmt.number(r.runs)} ·{' '}
                  {r.steps
                    ? t('tasks.checklist') + ' ' + fmt.number(r.checked) + ' / ' + fmt.number(r.steps)
                    : t('productivity.noList')}
                </small>
                {r.blocked && (
                  <small>
                    {t('productivity.waiting', {
                      tasks: r.waiting.map((n) => '#' + taskId(n)).join(', '),
                    })}
                  </small>
                )}
                {slices.gaps(r) && r.unchecked && (
                  <small>{t('productivity.next', { step: r.unchecked })}</small>
                )}
              </span>
            </button>
          )
        })}
      </section>
    </DetailsPanel>
  )
}
