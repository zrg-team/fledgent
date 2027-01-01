import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { CornerDownLeft, Plus, Search, X } from 'lucide-react'
import { Layer } from '../../components/Layer'
import { Pick } from '../../components/Pick'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { escapeKey } from '../../lib/keys'
import { statusIcon, statusName } from './Columns'
import { columnOf, stages, taskId, type Column, type Stage, type Task } from './model'
import type { Work } from './work'

/** What is worked on comes first, and what is done last. */
const rank = (stage: Stage) => (stage === 'in-progress' ? -1 : stages.indexOf(stage))
export const byStage = (a: Column, b: Column) => rank(a.stage) - rank(b.stage)

/** The tasks of the project in one searchable list. Everything that links a task asks here. */
export function TaskPalette({
  w,
  at,
  title,
  about,
  offer,
  activeFirst,
  choose,
  create,
  close,
  children,
}: {
  w: Pick<Work, 'tasks'>
  /** The button that opened it. The list then lies at that button. */
  at?: RefObject<HTMLElement | null>
  title: string
  /** What the task gets linked to. */
  about?: string
  /** Whether a task is in the list, or the reason why it can't be chosen. */
  offer: (task: Task) => boolean | string
  /** In the order of their status instead of that of the board. */
  activeFirst?: boolean
  choose: (task: Task) => void
  /** What else can be done while the project has no task at all. */
  create?: () => void
  close: () => void
  /** What stands above the list. It calls `restart` after a change to what is offered. */
  children?: (restart: () => void) => ReactNode
}) {
  const { t, fmt } = useI18n()
  const { tasks } = w
  const [query, search] = useState('')
  const [status, filter] = useState('')
  const [selection, select] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const q = query.trim().toLowerCase()
  const matches = useMemo(() => {
    const found = tasks.items.flatMap((x) => {
      const given = offer(x)
      const words = ['#' + taskId(x.name), x.title, x.name, ...x.owners, ...x.tags]
      if (!given || (q && !words.join(' ').toLowerCase().includes(q))) return []
      const reason = given === true ? undefined : given
      return [{ x, column: columnOf(tasks.columns, x.state), reason }]
    })
    if (activeFirst) found.sort((a, b) => byStage(a.column, b.column))
    return found
  }, [tasks.items, tasks.columns, offer, q, activeFirst])
  const statuses = useMemo(() => {
    const counts = new Map<string, number>()
    for (const { column } of matches) counts.set(column.id, (counts.get(column.id) ?? 0) + 1)
    return [
      { id: '', name: t('tasks.allStatuses'), count: fmt.number(matches.length) },
      ...tasks.columns.map((column) => {
        const Icon = statusIcon(column)
        return {
          id: column.id,
          name: statusName(column, t),
          count: fmt.number(counts.get(column.id) ?? 0),
          mark: <Icon />,
        }
      }),
    ]
  }, [matches, tasks.columns, t, fmt])
  const options = useMemo(
    () => (status ? matches.filter((o) => o.column.id === status) : matches),
    [matches, status],
  )
  const valid = useMemo(() => options.filter((o) => !o.reason), [options])
  const active = valid.find((o) => o.x.name === selection) ?? valid[0]
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [active?.x.name, offer, query, status])
  useEffect(() => {
    if (at) input.current?.focus()
  }, [])
  function restart() {
    select('')
    input.current?.focus()
  }

  const chooser = (
    <>
      <div className="foundBar">
        <Search size={17} />
        <input
          ref={input}
          role="combobox"
          aria-expanded="true"
          aria-controls={id}
          aria-activedescendant={active && id + active.x.name}
          aria-label={t('tasks.searchTasks')}
          placeholder={t('tasks.searchTasks')}
          autoComplete="off"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            select('')
          }}
          onKeyDown={(e) => {
            if (!active || e.nativeEvent.isComposing) return
            if (e.key === 'Enter') choose(active.x)
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              const delta = e.key === 'ArrowDown' ? 1 : -1
              select(valid[(valid.indexOf(active) + delta + valid.length) % valid.length].x.name)
            } else return
            e.preventDefault()
          }}
        />
        {!at && (
          <Pick
            label={t('tasks.status')}
            chosen={status}
            items={statuses}
            align="right"
            choose={(id) => {
              filter(id)
              restart()
            }}
          />
        )}
      </div>
      <div className="found" ref={list} role="listbox" id={id} aria-label={t('tasks.chooseTask')}>
        {options.map(({ x, reason, column }) => {
          const Icon = statusIcon(column)
          const selected = active?.x === x
          return (
            <div
              key={x.name}
              role="option"
              id={id + x.name}
              aria-selected={selected}
              aria-disabled={!!reason}
              data-stage={column.stage}
              onPointerMove={() => !reason && !selected && select(x.name)}
              onClick={() => !reason && choose(x)}
            >
              <Icon />
              <span className="ftLinkId">#{taskId(x.name)}</span>
              <span className="cut" title={x.title}>
                {x.title}
              </span>
              <small className="cut">{reason || statusName(column, t)}</small>
              <CornerDownLeft aria-hidden="true" />
            </div>
          )
        })}
        {!options.length && (
          <p>
            {create && tasks.loaded && !tasks.items.length ? (
              <button className="btn" onClick={create}>
                <Plus /> {t('tasks.createYourFirstTask')}
              </button>
            ) : (
              t(tasks.loaded || tasks.error ? 'tasks.noOtherMatchingTasks' : 'common.reading')
            )}
          </p>
        )}
      </div>
    </>
  )
  if (at)
    return (
      <Popover at={at} close={close} label={title} name="ftLinkPicker">
        {chooser}
      </Popover>
    )
  return (
    <Layer name="palette ftLinkPicker" label={title} close={close} light>
      <div className="dialogTop">
        <h2>{title}</h2>
        <span className="cut">{about}</span>
        <button
          className="iconBtn small"
          aria-label={t('common.close')}
          data-tip={t('common.close') + ' · ' + escapeKey}
          onClick={close}
        >
          <X />
        </button>
      </div>
      {children?.(restart)}
      {chooser}
      <footer>
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd>
          {t('search.choose')}
        </span>
        <span>
          <kbd>↵</kbd>
          {t('tasks.link')}
        </span>
      </footer>
    </Layer>
  )
}
