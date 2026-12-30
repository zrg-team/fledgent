import { useI18n } from '../../i18n/I18nProvider'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronRight,
  FileText,
  Link2,
  ListChecks,
  Network,
  Plus,
  SquareTerminal,
  UserRound,
  X,
} from 'lucide-react'
import { clients } from '@fledgent/contracts'
import { Logo } from '../../components/Logo'
import { Modal } from '../../components/Modal'
import { names } from '../../lib/clients'
import { Popover } from '../../components/Popover'
import { Tags, PriorityPicker } from './Labels'
import { StatusPicker, statusIcon } from './Columns'
import { columnOf, people, cycles, taskId, taskLinks, numberedRuns, stepSession, type Task, type Run } from './model'
import { active, dialog, resolve, status, type Work } from './work'
import { TaskNotes } from './Handoffs'
import type { EditorView } from 'prosemirror-view'
import { Description } from './Description'
import { LinkSteps, sessionRuns, StepSession } from './StepSessions'

export type Change = (patch: Partial<Task>, group?: object) => void
export const owner = (id: string, tr: import('@fledgent/i18n').Translator) =>
  id === 'You'
    ? tr('tasks.you')
    : id === 'Unassigned'
      ? tr('tasks.unassigned')
      : Object.hasOwn(names, id)
        ? names[id as keyof typeof names]
        : id
export function ClientIcon({ id }: { id: string }) {
  const index = clients.findIndex((c) => c === id)
  return index < 0 ? (
    <UserRound />
  ) : (
    <span className="clientLogo">
      <Logo index={index} />
    </span>
  )
}
export function Field({
  value,
  change,
  placeholder,
  label,
  next,
  focus,
  max,
}: {
  value: string
  change: (text: string, group: object) => void
  label: string
  placeholder?: string
  next?: () => void
  focus?: boolean
  max?: number
}) {
  const [draft, set] = useState<string>()
  const start = useRef({ text: value })
  const el = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const node = el.current!
    if (CSS.supports('field-sizing', 'content')) return
    const fit = () => {
      node.style.height = 'auto'
      node.style.height = node.scrollHeight + 'px'
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [draft, value])
  function apply(text: string) {
    if (text.trim() || !start.current.text) change(text.trim(), start.current)
  }
  return (
    <textarea
      className="ftField"
      ref={el}
      value={draft ?? value}
      aria-label={label}
      placeholder={placeholder || label}
      autoFocus={focus}
      rows={1}
      maxLength={max}
      onFocus={() => {
        start.current = { text: value }
        set(value)
      }}
      onChange={(e) => {
        const text = e.target.value.replace(/[\r\n]+/g, ' ')
        set(text)
        if (!(e.nativeEvent as InputEvent).isComposing) apply(text)
      }}
      onCompositionEnd={(e) => apply(e.currentTarget.value)}
      onBlur={(e) => {
        if (!e.target.value.trim()) {
          if (start.current.text) change(start.current.text, start.current)
        }
        set(undefined)
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          change(start.current.text, start.current)
          e.currentTarget.blur()
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
          if (e.currentTarget.value.trim() && !e.ctrlKey && !e.metaKey) next?.()
        }
      }}
    />
  )
}
export function TextFields({
  w,
  t,
  change,
  pick,
}: {
  w: Work
  t: Task
  change: Change
  pick?: (name: string) => void
}) {
  const { t: tr } = useI18n()
  const editor = useRef<EditorView | null>(null)
  return (
    <div className="ftTextFields">
      <h1>
        <Field
          value={t.title}
          change={(title, g) => change({ title }, g)}
          label={tr('tasks.taskTitle')}
          max={150}
          placeholder={tr('tasks.whatNeedsToHappen')}
          focus={!pick}
          next={() => editor.current?.focus()}
        />
      </h1>
      <Description
        w={w}
        name={t.name}
        editor={editor}
        value={t.description}
        pick={pick}
        change={(description, g) => change({ description }, g)}
      />
    </div>
  )
}
type PropertyProps = { w: Work; t: Task; change: Change }
function Assignees({ w, t, change }: PropertyProps) {
  const { t: tr } = useI18n()
  const at = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  const choices = open
    ? [...new Set([...people, ...t.owners, ...w.tasks.items.flatMap((x) => x.owners)])]
    : []
  const label = t.owners.map((id) => owner(id, tr)).join(', ') || tr('tasks.unassigned')
  return (
    <>
      <button
        className="ftProperty"
        type="button"
        ref={at}
        aria-expanded={open}
        aria-label={tr('tasks.assignees')}
        title={label}
        onClick={() => show(!open)}
      >
        {t.owners.length ? (
          t.owners.slice(0, 3).map((id) => <ClientIcon key={id} id={id} />)
        ) : (
          <UserRound />
        )}
        <span className="cut">
          {t.owners.length > 2 ? tr('tasks.assignedCount', { count: t.owners.length }) : label}
        </span>
      </button>
      {open && (
        <Popover
          at={at}
          name="ftOptions"
          label={tr('tasks.assignees')}
          role="menu"
          close={() => show(false)}
        >
          <button
            role="menuitemcheckbox"
            aria-checked={!t.owners.length}
            onClick={() => change({ owners: [] })}
          >
            <UserRound />
            <span>{tr('tasks.unassigned')}</span>
            {!t.owners.length && <Check />}
          </button>
          {choices.map((id) => {
            const checked = t.owners.includes(id)
            return (
              <button
                key={id}
                role="menuitemcheckbox"
                aria-checked={checked}
                onClick={() =>
                  change({
                    owners: checked ? t.owners.filter((x) => x !== id) : [...t.owners, id],
                  })
                }
              >
                <ClientIcon id={id} />
                <span className="cut">{owner(id, tr)}</span>
                {checked && <Check />}
              </button>
            )
          })}
        </Popover>
      )}
    </>
  )
}

export function Properties({ w, t, change }: PropertyProps) {
  return (
    <div className="ftProps">
      <StatusPicker w={w} state={t.state} select={(state) => change({ state })} />
      <PriorityPicker value={t.priority} onChange={(priority) => change({ priority })} />
      <Assignees w={w} t={t} change={change} />
      <Tags w={w} t={t} change={change} />
    </div>
  )
}
export function Checklist({
  w,
  t,
  change,
  actions,
  selected,
}: {
  w: Work
  t: Task
  change: Change
  actions?: Actions
  selected?: Run
}) {
  const { t: tr } = useI18n()
  const [adding, set] = useState(false)
  const [text, write] = useState('')
  const entry = useRef<HTMLInputElement>(null)
  const runs = sessionRuns(t, selected)
  const list = t.checks
  const done = list.filter((x) => x.ok).length
  const add = () => {
    write('')
    set(true)
  }
  function finish(more = false) {
    if (text.trim()) change({ checks: [...list, { text: text.trim(), ok: false }] })
    write('')
    set(more)
  }
  return (
    <section className="ftSection ftChecklist">
      <div className="ftBetween">
        <h3>
          {tr('tasks.checklist')}{' '}
          <small>
            {done} / {list.length}
          </small>
        </h3>
        <div className="ftActions">
          <progress max={list.length || 1} value={done} />
          {selected && list.length > 0 && (
            <LinkSteps key={selected.id} w={w} runs={runs} t={t} change={change} selected={selected} />
          )}
        </div>
      </div>
      {list.map((c, i) => (
        <div key={i} className="ftStep">
          <input
            type="checkbox"
            checked={c.ok}
            aria-label={tr('tasks.completeStep') + ' ' + (i + 1)}
            onChange={() => change({ checks: list.map((x, j) => (j === i ? { ...x, ok: !x.ok } : x)) })}
          />
          <Field
            value={c.text}
            label={tr('tasks.checklistStep') + ' ' + (i + 1)}
            max={220}
            change={(text, g) =>
              change({ checks: list.map((x, j) => (j === i ? { ...x, text } : x)) }, g)
            }
            next={add}
          />
          <StepSession
            w={w}
            t={t}
            change={change}
            actions={actions}
            index={i}
            runs={runs}
            selected={selected}
          />
          <button
            className="iconBtn small"
            aria-label={tr('tasks.removeStep')}
            data-tip={tr('tasks.removeStep')}
            onClick={() => change({ checks: list.filter((_, j) => i !== j) })}
          >
            <X />
          </button>
        </div>
      ))}
      {adding && (
        <input
          className="ftAdd"
          aria-label={tr('tasks.newStep')}
          ref={entry}
          autoFocus
          maxLength={220}
          placeholder={tr('tasks.describeTheNextStep')}
          value={text}
          onChange={(e) => write(e.target.value)}
          onBlur={() => finish()}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') {
              e.stopPropagation()
              set(false)
              write('')
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              finish(!!text.trim())
            }
          }}
        />
      )}
      <button className="ftText" onClick={add}>
        <Plus /> {tr('tasks.addStep')}
      </button>
    </section>
  )
}
export type Actions = {
  pick: (name: string) => void
  manage: (t: Task, r?: Run) => void
  map: (t: Task) => void
}
export function Connections({
  w,
  t,
  actions,
  selected,
  manage = false,
  onMap = false,
}: {
  onMap?: boolean
  selected?: string
  w: Work
  t: Task
  actions: Actions
  manage?: boolean
}) {
  const { t: tr } = useI18n()
  const { tasks, id, sources } = w
  const { missing, edges } = taskLinks(t, tasks.items)
  function unlink(x: Task) {
    const a = t.needs.includes(x.name) || t.related.includes(x.name) ? t : x
    const remove = (name: string) => name !== (a === t ? x : t).name
    tasks.put({ ...a, related: a.related.filter(remove), needs: a.needs.filter(remove) })
  }
  const sessions = sessionRuns(t)
  const linked = new Map<string, number>()
  for (const { session } of t.checks) {
    if (session) linked.set(session, (linked.get(session) || 0) + 1)
  }
  return (
    <>
      <TaskNotes w={w} task={t} />
      <section className="ftSection">
        <div className="ftBetween">
          <h3>
            <SquareTerminal /> {tr('tasks.runs')} <small>{t.runs.length}</small>
          </h3>
          <button className="ftText" onClick={() => dialog({ id, view: 'link', task: t.name })}>
            <Link2 />
            {tr('tasks.linkRun')}
          </button>
        </div>
        {manage && (
          <small>
            {sessions.size} {tr('tasks.sessions')} ·{' '}
            {t.runs.filter((r) => active(resolve(sources, r))).length} {tr('tasks.active')}
          </small>
        )}
        {numberedRuns(t.runs).map(({ r, number }) => (
          <TaskRunRow
            key={r.id}
            w={w}
            t={t}
            r={r}
            number={number}
            actions={actions}
            steps={linked.get(stepSession(r))}
            selected={manage && selected === r.id}
          />
        ))}
        <div className="ftBetween">
          {!manage && t.runs.length > 0 ? (
            <button className="ftText" onClick={() => actions.manage(t)}>
              {tr('tasks.manageRuns')} <ChevronRight />
            </button>
          ) : (
            <span />
          )}
          <button className="ftText" onClick={() => dialog({ id, view: 'launch', task: t.name })}>
            <Plus />
            {tr('tasks.newRun')}
          </button>
        </div>
      </section>
      <section className="ftSection">
        <div className="ftBetween">
          <h3>
            <Link2 /> {tr('tasks.linkedTasks')} <small>{edges.length + missing.length}</small>
          </h3>
          <LinkTaskButton w={w} t={t} edges={edges} />
        </div>
        {missing.map((name) => (
          <div className="ftEdge" key={name}>
            <small>{t.needs.includes(name) ? tr('tasks.needs') : tr('tasks.related')}</small>
            <span className="cut">
              {name} · {tr('tasks.fileUnavailable')}
            </span>
            <button
              className="iconBtn small"
              aria-label={tr('tasks.removeLink')}
              data-tip={tr('tasks.removeLink')}
              onClick={() =>
                tasks.put({
                  ...t,
                  needs: t.needs.filter((n) => n !== name),
                  related: t.related.filter((n) => n !== name),
                })
              }
            >
              <X />
            </button>
          </div>
        ))}
        {edges.map(({ x, kind }) => {
          const Icon = statusIcon(columnOf(tasks.columns, x.state))
          return (
            <div className="ftEdge" key={x.name}>
              <button onClick={() => actions.pick(x.name)}>
                <small>{tr(`tasks.${kind}`)}</small>
                <Icon />#{taskId(x.name)} <span className="cut">{x.title}</span>
              </button>
              <button
                className="iconBtn small"
                aria-label={tr('tasks.removeLink')}
                data-tip={tr('tasks.removeLink')}
                onClick={() => unlink(x)}
              >
                <X />
              </button>
            </div>
          )
        })}
        {!onMap && (
          <button className="ftText" onClick={() => actions.map(t)}>
            <Network />
            {tr('tasks.showOnMap')}
          </button>
        )}
      </section>
    </>
  )
}
export function TaskRunRow({
  w,
  t,
  r,
  number,
  actions,
  selected = false,
  steps = 0,
  map = false,
}: {
  w: Work
  t: Task
  r: Run
  number: number
  actions: Actions
  selected?: boolean
  steps?: number
  map?: boolean
}) {
  const { t: tr } = useI18n()
  const s = resolve(w.sources, r),
    mood = status(s)
  return (
    <button
      data-mood={mood}
      className={map ? 'nodeRow ftMapRun' : 'ftRun'}
      aria-pressed={selected || undefined}
      onClick={() => actions.manage(t, r)}
    >
      <ClientIcon id={r.client} />
      <span>
        <b>{s?.title || r.title}</b>
        <small title={r.key || r.id}>
          {names[r.client]} ·{' '}
          <span className="ftSessionId">{r.key?.slice(0, 10) || r.id.slice(0, 10)} · </span>
          {tr('tasks.run')} {number}
        </small>
      </span>
      {steps > 0 && (
        <span className="ftLinkedSteps" data-tip={tr('tasks.linkedSteps')}>
          <ListChecks aria-label={tr('tasks.linkedSteps')} /> {steps}
        </span>
      )}
      <em>
        {mood === 'waiting'
          ? tr('tasks.needsYou')
          : mood === 'ended'
            ? tr('tasks.finished')
            : tr(`terminals.mood_${mood === 'unknown' ? 'open' : mood}`)}
      </em>
    </button>
  )
}
export function LinkTaskButton({
  w,
  t,
  edges,
}: {
  w: Work
  t: Task
  edges: ReturnType<typeof taskLinks>['edges']
}) {
  const { t: tr } = useI18n()
  const { tasks } = w
  const [link, set] = useState(false),
    [type, choose] = useState('needs'),
    [q, search] = useState('')
  const linked = link ? new Set(edges.map((e) => e.x.name)) : undefined
  const all = linked
    ? tasks.items.filter(
        (x) =>
          x.name !== t.name &&
          !linked.has(x.name) &&
          ('#' + taskId(x.name) + ' ' + x.title).toLowerCase().includes(q.toLowerCase()),
      )
    : []
  function connect(x: Task) {
    if (type === 'blocks') tasks.put({ ...x, needs: [...x.needs, t.name] })
    else if (type === 'needs') tasks.put({ ...t, needs: [...t.needs, x.name] })
    else tasks.put({ ...t, related: [...t.related, x.name] })
    set(false)
  }
  return (
    <>
      <button className="ftText" onClick={() => set(true)}>
        <Plus /> {tr('tasks.linkTask')}
      </button>
      {link && (
        <Modal title={tr('tasks.linkTask')} close={() => set(false)} name="ftModal">
          <div className="ftActions">
            <select
              value={type}
              aria-label={tr('tasks.relationship')}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="needs">{tr('tasks.needs')}</option>
              <option value="blocks">{tr('tasks.blocks')}</option>
              <option value="related">{tr('tasks.relatedTo')}</option>
            </select>
            <input
              type="search"
              value={q}
              placeholder={tr('tasks.searchTasks')}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          {all.map((x) => {
            const invalid =
              type !== 'related' &&
              (type === 'needs'
                ? cycles(tasks.items, t.name, x.name)
                : cycles(tasks.items, x.name, t.name))
            return (
              <button key={x.name} disabled={invalid} className="ftPick" onClick={() => connect(x)}>
                #{taskId(x.name)} {x.title}
                {invalid && ' · ' + tr('tasks.circularDependency')}
              </button>
            )
          })}
          {!all.length && <p>{tr('tasks.noOtherMatchingTasks')}</p>}
        </Modal>
      )}
    </>
  )
}
export function NewTask({
  w,
  task,
  save,
  close,
}: {
  w: Work
  task: Task
  save: (t: Task) => void
  close: () => void
}) {
  const { t: tr } = useI18n()
  const [t, set] = useState(task)
  const change: Change = (patch) => set((x) => ({ ...x, ...patch }))
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!e.isComposing && e.key === 'Enter' && (e.ctrlKey || e.metaKey) && t.title) save(t)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [t, save])
  return (
    <Modal title={tr('tasks.newTask')} name="ftModal ftCreate" close={close}>
      <TextFields w={w} t={t} change={change} />
      <Properties w={w} t={t} change={change} />
      <Checklist w={w} t={t} change={change} />
      <div className="formEnd">
        <small>
          <FileText /> {task.name}
        </small>
        <button className="btn" onClick={close}>
          {tr('tasks.cancel')}
        </button>
        <button className="btn primary" disabled={!t.title.trim()} onClick={() => save(t)}>
          <Check />
          {tr('tasks.createTask')}
        </button>
      </div>
    </Modal>
  )
}
export function TaskPath({ folder, name }: { folder: string; name: string }) {
  const separator = folder.includes('\\') ? '\\' : '/'
  const dir = folder.replace(/[\\/]+$/, '')
  return (
    <code className="plainCode ftTaskPath" title={dir + separator + name}>
      <span className="cut">{dir}</span>
      <span>
        {separator}
        {name}
      </span>
    </code>
  )
}
export function TaskFile({ t, open, path }: { path: string; t: Task; open: () => void }) {
  const { t: tr } = useI18n()
  return (
    <section className="ftSection">
      <h3>{tr('tasks.taskFile')}</h3>
      <button className="ftPick ftTaskFile" onClick={open}>
        <FileText />
        <TaskPath folder={path} name={t.name} />
        <ChevronRight />
      </button>
    </section>
  )
}
