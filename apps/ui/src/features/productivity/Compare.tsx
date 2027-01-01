import { ChevronRight, Unlink, UserRound } from 'lucide-react'
import { useMemo, useState } from 'react'
import { PageControls, usePage } from './PageControls'
import { ClientLogo } from '../../components/ClientLogo'
import { Filters } from '../../components/shelf/Filters'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { AgentAvatar } from '../agents/AgentAvatars'
import { PriorityIcon, priorityKeys } from '../tasks/Labels'
import { owner } from '../tasks/model'
import type { Inspect } from './Evidence'
import type { Breakdown, Comparison, Outcome, Summary } from './outcomes'

const metrics = {
  solved: (s: Summary) => s.solved,
  completion: (s: Summary) => s.solved / s.total,
  single: (s: Summary) => (s.linked ? s.single / s.linked : -1),
  quality: (s: Summary) => (s.lists ? s.complete / s.lists : -1),
  blocked: (s: Summary) => s.blocked,
}

type Sort = keyof typeof metrics
export function Compare({
  comparison,
  projects,
  singleProject,
  by,
  choose,
  show,
  active,
}: {
  comparison: Comparison
  projects: Map<string, string>
  singleProject: boolean
  by: Breakdown
  choose: (by: Breakdown) => void
  show: Inspect
  active?: Outcome[]
}) {
  const { t, fmt } = useI18n()
  const [sort, order] = useState<Sort>('solved')
  const labels = {
    client: t('common.client'),
    owner: t('productivity.assignee'),
    project: t('common.agent'),
    priority: t('tasks.priority'),
  }
  const columns = {
    solved: t('productivity.solved'),
    completion: t('productivity.completion'),
    single: t('productivity.oneRun'),
    quality: t('productivity.allChecked'),
    blocked: t('tasks.blocked'),
  }
  const rank = metrics[sort]
  const groups = useMemo(
    () =>
      sort === 'solved'
        ? comparison.groups
        : [...comparison.groups].sort((a, b) => rank(b.sum) - rank(a.sum)),
    [comparison, rank, sort],
  )
  const page = usePage(groups)
  const fraction = (n: number, total: number) =>
    total ? fmt.number(n) + ' / ' + fmt.number(total) : '—'
  return (
    <section className="prodCompare">
      <div className="prodCompareHead">
        <h2>{t('productivity.compare')}</h2>
        <Filters
          label={t('productivity.group')}
          items={(Object.keys(labels) as Breakdown[])
            .filter((id) => id !== 'project' || !singleProject)
            .map((id) => ({ id, name: labels[id] }))}
          chosen={by}
          choose={choose}
        />
        <label>
          {t('productivity.sort')}
          <select value={sort} onChange={(e) => order(e.target.value as Sort)}>
            {(Object.keys(metrics) as Sort[]).map((id) => (
              <option key={id} value={id}>
                {columns[id]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <PageControls page={page} />
      <div className="prodRanks card">
        <div className="prodLine prodHeads" aria-hidden="true">
          <span>{labels[by]}</span>
          {Object.values(columns).map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        {page.items.map(({ key, client, rows, owner: person, sum: s, solo }) => {
          const first = rows[0]
          const name =
            by === 'client'
              ? client
                ? names[client]
                : t('productivity.unlinked')
              : by === 'project'
                ? projects.get(key)!
                : by === 'priority'
                  ? t(priorityKeys[first.priority])
                  : person
                    ? owner(person, t)
                    : t('tasks.unassigned')
          const sub =
            by === 'owner' && person && !singleProject ? projects.get(first.project) : undefined
          const title = sub ? name + ' · ' + sub : name
          return (
            <button
              key={key}
              className="prodLine"
              data-client={client}
              data-active={rows === active}
              onClick={() => show({ title, rows, slice: 'all' })}
            >
              <span className="prodWho">
                <i>
                  {client ? (
                    <ClientLogo c={client} bare />
                  ) : by === 'project' ? (
                    <AgentAvatar id={key} />
                  ) : by === 'priority' ? (
                    <PriorityIcon value={first.priority} />
                  ) : person ? (
                    <UserRound />
                  ) : (
                    <Unlink />
                  )}
                </i>
                <span className="cut" title={title}>
                  <b>{name}</b>
                  {sub && <small className="cut">{sub}</small>}
                  {solo && (
                    <small>
                      {t('productivity.solo')} {fraction(solo.solved, solo.total)} ·{' '}
                      {t('productivity.shared')} {s.shared}
                    </small>
                  )}
                </span>
              </span>
              <span data-label={columns.solved}>
                <b>{fraction(s.solved, s.total)}</b>
              </span>
              <span className="prodRate" data-label={columns.completion}>
                <i>
                  <i style={{ width: (100 * s.solved) / s.total + '%' }} />
                </i>
                {fmt.percent(s.solved / s.total)}
              </span>
              <span data-label={columns.single}>{fraction(s.single, s.linked)}</span>
              <span data-label={columns.quality} data-alert={s.complete < s.lists}>
                {fraction(s.complete, s.lists)}
              </span>
              <span data-label={columns.blocked} data-alert={!!s.blocked}>
                {fmt.number(s.blocked)}
              </span>
              <ChevronRight />
            </button>
          )
        })}
      </div>
    </section>
  )
}
