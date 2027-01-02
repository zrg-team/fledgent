import { useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDotDashed,
  Ellipsis,
  Plus,
  Trash2,
} from 'lucide-react'
import type { Translator } from '@fledgent/i18n'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import {
  boardFile,
  moveColumn,
  columnId,
  columnOf,
  stages,
  taskId,
  type Task,
  unplaced,
  type Column,
  type Stage,
} from './model'
import { dialog } from './dialog'
import { working, type Work } from './work'

export const statusIcon = (c: Column) =>
  c.id === unplaced.id
    ? CircleDashed
    : c.stage === 'done'
      ? CircleCheck
      : c.stage === 'in-progress'
        ? CircleDotDashed
        : Circle
export const statusName = (c: Column, tr: Translator) =>
  c.title ??
  (c.id === unplaced.id
    ? tr('tasks.noStatus')
    : c.stage === 'done'
      ? tr('tasks.Done')
      : c.stage === 'in-progress'
        ? tr('tasks.progress')
        : tr('tasks.todo'))

function ColumnForm({
  w,
  column,
  finish,
}: {
  w: Work
  column?: Column
  finish: (id?: string) => void
}) {
  const { t } = useI18n()
  const { tasks } = w
  const cols = tasks.columns
  const [title, type] = useState(column ? statusName(column, t) : '')
  const [stage, choose] = useState<Stage>(column?.stage ?? 'todo')
  const [removing, confirm] = useState(false)
  const at = cols.findIndex((c) => c.id === column?.id)
  const name = title.trim()
  const duplicate =
    !!name &&
    cols.some((c) => c.id !== column?.id && statusName(c, t).toLowerCase() === name.toLowerCase())
  const cards = column ? tasks.items.filter((x) => x.state === column.id) : []
  const locked =
    stage !== column?.stage &&
    stage !== 'todo' &&
    cards.some((x) => tasks.blocked(x).length || (stage === 'done' && working(w, x).length))
  function move(delta: number) {
    if (column) tasks.setColumns(moveColumn(cols, column.id, cols[at + delta].id))
    finish()
  }
  if (removing && column)
    return (
      <div className="ftColumnForm">
        <strong>{t('tasks.removeColumn')}</strong>
        <p>{t('tasks.moveUnplaced', { count: cards.length })}</p>
        <div className="ftBetween">
          <button className="btn small" onClick={() => confirm(false)}>
            {t('tasks.cancel')}
          </button>
          <button
            className="btn small"
            onClick={() => {
              tasks.setColumns(cols.filter((c) => c.id !== column.id))
              finish()
            }}
          >
            {t('tasks.remove')}
          </button>
        </div>
      </div>
    )
  return (
    <form
      className="ftColumnForm"
      onSubmit={(e) => {
        e.preventDefault()
        if (!name || duplicate || locked || (column && at < 1)) return
        const next = {
          id: column?.id ?? columnId(name, cols),
          title: name,
          stage,
        }
        tasks.setColumns(column ? cols.map((c) => (c.id === column.id ? next : c)) : [...cols, next])
        finish(next.id)
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="ftBetween">
        <strong>{t(column ? 'tasks.editColumn' : 'tasks.addColumn')}</strong>
        {column && (
          <div className="ftMove">
            <button
              type="button"
              className="iconBtn small"
              disabled={at <= 1}
              aria-label={t('tasks.moveLeft')}
              data-tip={t('tasks.moveLeft')}
              onClick={() => move(-1)}
            >
              <ArrowLeft />
            </button>
            <button
              type="button"
              className="iconBtn small"
              disabled={at >= cols.length - 1}
              aria-label={t('tasks.moveRight')}
              data-tip={t('tasks.moveRight')}
              onClick={() => move(1)}
            >
              <ArrowRight />
            </button>
          </div>
        )}
      </div>
      <input
        autoFocus
        onFocus={(e) => e.target.select()}
        maxLength={60}
        placeholder={t('tasks.columnName')}
        aria-label={t('tasks.columnName')}
        value={title}
        onChange={(e) => type(e.target.value)}
      />
      {duplicate && <small role="alert">{t('tasks.columnExists')}</small>}
      <label>
        {t('tasks.countsAs')}
        <select value={stage} onChange={(e) => choose(e.target.value as Stage)}>
          {stages.map((s) => (
            <option key={s} value={s}>
              {statusName({ id: s, stage: s }, t)}
            </option>
          ))}
        </select>
      </label>
      {locked && column && (
        <>
          <small role="alert">{t('tasks.columnLocked')}</small>
          <button
            type="button"
            className="btn small"
            onClick={() => {
              finish()
              dialog({
                view: 'blockers',
                id: w.id,
                column: column.id,
                includeSessions: stage === 'done',
              })
            }}
          >
            {t('tasks.reviewBlockers')}
          </button>
        </>
      )}
      <div className="ftBetween">
        {column ? (
          <button className="ftDanger" type="button" onClick={() => confirm(true)}>
            <Trash2 />
            {t('tasks.removeColumn')}
          </button>
        ) : (
          <button type="button" className="btn small" onClick={() => finish()}>
            {t('tasks.cancel')}
          </button>
        )}
        <button className="btn small primary" type="submit" disabled={!name || duplicate || locked}>
          {t(column ? 'tasks.saveColumn' : 'tasks.addColumn')}
        </button>
      </div>
    </form>
  )
}

export function ColumnButton({
  w,
  column,
  changed,
}: {
  w: Work
  column?: Column
  changed: () => void
}) {
  const { t } = useI18n()
  const anchor = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  const label = column ? t('tasks.editColumn') + ' · ' + statusName(column, t) : t('tasks.addColumn')
  if (column?.id === unplaced.id) return null
  return (
    <>
      <button
        ref={anchor}
        type="button"
        className={column ? 'iconBtn small' : 'ftAddColumn'}
        aria-label={label}
        data-tip={column && label}
        disabled={w.tasks.invalid.includes(boardFile)}
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        {column ? (
          <Ellipsis />
        ) : (
          <>
            <Plus />
            {label}
          </>
        )}
      </button>
      {open && (
        <Popover at={anchor} label={label} name="ftColumnPop" close={() => show(false)}>
          <ColumnForm
            w={w}
            column={column}
            finish={(id) => {
              show(false)
              changed()
              if (!column && id)
                requestAnimationFrame(() => {
                  const canvas = anchor.current?.closest('.ftWork')?.querySelector('.ftCanvas')
                  if (canvas) canvas.scrollLeft = canvas.scrollWidth
                })
            }}
          />
        </Popover>
      )}
    </>
  )
}

/** Short choice inside a list, without opening a second popover. */
export function StatusSelect({
  columns,
  task,
  value,
  select,
  disabled,
}: {
  columns: Column[]
  task: Task
  value: string
  select: (state: string) => void
  disabled?: boolean
}) {
  const { t } = useI18n()
  return (
    <select
      className="ftStatusSelect"
      aria-label={t('tasks.status') + ' · #' + taskId(task.name) + ' ' + task.title}
      value={value}
      title={statusName(columnOf(columns, value), t)}
      onChange={(e) => select(e.target.value)}
      disabled={disabled}
    >
      {columns.map((c) => (
        <option key={c.id} value={c.id}>
          {statusName(c, t)}
        </option>
      ))}
    </select>
  )
}

export function StatusPicker({
  w,
  state,
  select,
}: {
  w: Work
  state: string
  select: (id: string) => void
}) {
  const { t } = useI18n()
  const anchor = useRef<HTMLButtonElement>(null)
  const [mode, show] = useState<'closed' | 'pick' | 'add'>('closed')
  const current = columnOf(w.tasks.columns, state)
  const Icon = statusIcon(current)
  const close = () => show('closed')
  function finish(id?: string) {
    close()
    if (id) select(id)
  }
  return (
    <>
      <button
        type="button"
        className="ftProperty"
        ref={anchor}
        aria-label={t('tasks.status')}
        aria-expanded={mode !== 'closed'}
        onClick={() => show(mode === 'closed' ? 'pick' : 'closed')}
      >
        <Icon />
        <span className="cut">{statusName(current, t)}</span>
      </button>
      {mode !== 'closed' && (
        <Popover
          at={anchor}
          label={t(mode === 'add' ? 'tasks.addColumn' : 'tasks.status')}
          name={mode === 'add' ? 'ftColumnPop' : 'ftOptions'}
          role={mode === 'add' ? 'dialog' : 'menu'}
          close={close}
        >
          {mode === 'add' ? (
            <ColumnForm w={w} finish={finish} />
          ) : (
            <>
              {w.tasks.columns.map((c) => {
                const OptionIcon = statusIcon(c)
                return (
                  <button
                    role="menuitemradio"
                    key={c.id}
                    aria-checked={c.id === state}
                    onClick={() => finish(c.id)}
                  >
                    <OptionIcon />
                    <span className="cut">{statusName(c, t)}</span>
                    {c.id === state && <Check />}
                  </button>
                )
              })}
              <button
                className="ftNewOption"
                disabled={w.tasks.invalid.includes(boardFile)}
                onClick={() => show('add')}
              >
                <Plus />
                {t('tasks.addColumn')}
              </button>
            </>
          )}
        </Popover>
      )}
    </>
  )
}
