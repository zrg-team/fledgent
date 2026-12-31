import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  ArrowLeftToLine,
  ArrowRightFromLine,
  CornerDownLeft,
  CornerLeftUp,
  Link2,
  ListTree,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { Choices } from '../../components/Choices'
import { Layer } from '../../components/Layer'
import { useI18n } from '../../i18n/I18nProvider'
import { statusIcon, statusName } from './Columns'
import { columnOf, linkConflicts, taskId, taskLinks, type LinkKind, type Task } from './model'
import type { Work } from './work'

type Props = { w: Work; t: Task; startWithChild?: boolean }

export function LinkTaskButton(props: Props) {
  const { t } = useI18n()
  const [open, show] = useState(false)
  return (
    <>
      <button className="ftText" onClick={() => show(true)}>
        {props.startWithChild ? <Link2 /> : <Plus />}
        {t(props.startWithChild ? 'tasks.linkChildTask' : 'tasks.linkTask')}
      </button>
      {open && <Picker {...props} close={() => show(false)} />}
    </>
  )
}

function Picker({ w, t: task, startWithChild, close }: Props & { close: () => void }) {
  const { t } = useI18n()
  const { tasks } = w
  const [kind, choose] = useState<LinkKind>(startWithChild ? 'child' : 'needs')
  const [query, search] = useState('')
  const [selection, select] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const conflicts = useMemo(
    () => linkConflicts(tasks.items, task.name, kind),
    [tasks.items, task.name, kind],
  )
  const linked = useMemo(
    () => new Set(taskLinks(task, tasks.items).edges.map(({ x }) => x.name)),
    [task, tasks.items],
  )
  const q = query.trim().toLowerCase()
  const options = useMemo(() => {
    const circular =
      kind === 'parent'
        ? 'tasks.circularChild'
        : kind === 'child'
          ? 'tasks.circularParent'
          : 'tasks.circularDependency'
    return tasks.items
      .filter((x) => {
        if (x.name === task.name) return false
        if (
          kind === 'child'
            ? x.parent === task.name
            : kind === 'parent'
              ? task.parent === x.name
              : linked.has(x.name)
        )
          return false
        return !q || ('#' + taskId(x.name) + ' ' + x.title + ' ' + x.name).toLowerCase().includes(q)
      })
      .map((x) => ({
        x,
        reason: conflicts.has(x.name)
          ? t(circular)
          : (kind === 'child' && x.parent) || (kind === 'parent' && task.parent)
            ? t('tasks.hasParent')
            : undefined,
      }))
  }, [kind, task, tasks.items, linked, q, conflicts, t])
  const valid = useMemo(() => options.filter((o) => !o.reason), [options])
  const active = valid.find((o) => o.x.name === selection) ?? valid[0]
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [active?.x.name, kind, query])

  function connect(x: Task) {
    if (kind === 'child') tasks.put({ ...x, parent: task.name }, true)
    else if (kind === 'parent') tasks.put({ ...task, parent: x.name }, true)
    else if (kind === 'blocks') tasks.put({ ...x, needs: [...x.needs, task.name] })
    else if (kind === 'needs') tasks.put({ ...task, needs: [...task.needs, x.name] })
    else tasks.put({ ...task, related: [...task.related, x.name] })
    close()
  }

  return (
    <Layer name="palette ftLinkPicker" label={t('tasks.linkTask')} close={close} light>
      <div className="dialogTop">
        <h2>{t('tasks.linkTask')}</h2>
        <span className="cut">
          #{taskId(task.name)} · {task.title}
        </span>
        <button className="iconBtn small" aria-label={t('common.close')} onClick={close}>
          <X />
        </button>
      </div>
      <Choices
        name="wide"
        label={t('tasks.relationship')}
        chosen={kind}
        choose={(value) => {
          choose(value)
          select('')
          input.current?.focus()
        }}
        items={[
          { id: 'needs', name: t('tasks.needs'), icon: ArrowLeftToLine },
          { id: 'blocks', name: t('tasks.blocks'), icon: ArrowRightFromLine },
          { id: 'related', name: t('tasks.relatedTo'), icon: Link2 },
          { id: 'child', name: t('tasks.parentOf'), icon: ListTree },
          {
            id: 'parent',
            name: t('tasks.childOf'),
            icon: CornerLeftUp,
            disabled: !!task.parent,
            tip: task.parent ? t('tasks.hasParent') : undefined,
          },
        ]}
      />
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
            if (e.key === 'Enter') connect(active.x)
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              const delta = e.key === 'ArrowDown' ? 1 : -1
              select(valid[(valid.indexOf(active) + delta + valid.length) % valid.length].x.name)
            } else return
            e.preventDefault()
          }}
        />
      </div>
      <div className="found" ref={list} role="listbox" id={id} aria-label={t('tasks.chooseTask')}>
        {options.map(({ x, reason }) => {
          const column = columnOf(tasks.columns, x.state)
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
              onClick={() => !reason && connect(x)}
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
        {!options.length && <p>{t('tasks.noOtherMatchingTasks')}</p>}
      </div>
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
