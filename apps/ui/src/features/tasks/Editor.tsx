import { useI18n } from '../../i18n/I18nProvider'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ChartNoAxesColumn,
  Check,
  ChevronRight,
  Circle,
  CircleCheck,
  CircleDotDashed,
  FileText,
  Link2,
  Network,
  Plus,
  SquareTerminal,
  Tag,
  UserRound,
  X,
} from 'lucide-react'
import { clients } from '@fledgent/contracts'
import { Logo } from '../../components/Logo'
import { Modal } from '../../components/Modal'
import { names } from '../../lib/clients'
import { people, priorities, states, cycles, taskId, type Task, type Run } from './model'
import { active, dialog, resolve, status, type Work } from './work'
import { TaskNotes } from './Handoffs'
import type { EditorView } from 'prosemirror-view'
import { Description } from './Description'

export type Change = (patch: Partial<Task>, group?: object) => void
export const icons = [Circle, CircleDotDashed, CircleCheck]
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
export function Properties({ t, change }: { t: Task; change: Change }) {
  const { t: tr } = useI18n()
  const Icon = icons[t.state],
    stateNames = [tr('tasks.todo'), tr('tasks.progress'), tr('tasks.Done')]
  const group = useRef({ tag: t.tag })
  const levels = [tr('tasks.low'), tr('tasks.medium'), tr('tasks.high')]
  return (
    <div className="ftProps">
      <label>
        <Icon />
        <span>{stateNames[t.state]}</span>
        <select
          aria-label={tr('tasks.status')}
          value={t.state}
          onChange={(e) => change({ state: +e.target.value })}
        >
          {states.map((x, i) => (
            <option key={x} value={i}>
              {stateNames[i]}
            </option>
          ))}
        </select>
      </label>
      <label>
        <ChartNoAxesColumn />
        <span>{levels[priorities.indexOf(t.priority)]}</span>
        <select
          aria-label={tr('tasks.priority')}
          value={t.priority}
          onChange={(e) => change({ priority: e.target.value })}
        >
          {priorities.map((p, i) => (
            <option key={p} value={p}>
              {levels[i]}
            </option>
          ))}
        </select>
      </label>
      <label>
        <ClientIcon id={t.owner} />
        <span>{owner(t.owner, tr)}</span>
        <select
          aria-label={tr('tasks.owner')}
          value={t.owner}
          onChange={(e) => change({ owner: e.target.value })}
        >
          {people.map((p) => (
            <option value={p} key={p}>
              {owner(p, tr)}
            </option>
          ))}
        </select>
      </label>
      <label>
        <Tag />
        <input
          placeholder={tr('tasks.addTag')}
          value={t.tag}
          aria-label={tr('tasks.taskTag')}
          maxLength={32}
          onFocus={() => (group.current = { tag: t.tag })}
          onChange={(e) => change({ tag: e.target.value }, group.current)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') {
              e.stopPropagation()
              change(group.current, group.current)
            }
            if (e.key === 'Escape' || e.key === 'Enter') {
              e.preventDefault()
              e.currentTarget.blur()
            }
          }}
        />
      </label>
    </div>
  )
}
export function Checklist({ t, change }: { t: Task; change: Change }) {
  const { t: tr } = useI18n()
  const [adding, set] = useState(false)
  const [text, write] = useState('')
  const entry = useRef<HTMLInputElement>(null)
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
    <section className="ftSection">
      <div className="ftBetween">
        <h3>
          {tr('tasks.checklist')}{' '}
          <small>
            {done} / {list.length}
          </small>
        </h3>
        <progress max={list.length || 1} value={done} />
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
}: {
  selected?: string
  w: Work
  t: Task
  actions: Actions
  manage?: boolean
}) {
  const { t: tr } = useI18n()
  const { tasks, id, sources } = w
  const [link, set] = useState(false),
    [type, choose] = useState('needs'),
    [q, search] = useState('')
  const missing = [...new Set([...t.needs, ...t.related])].filter((name) => !tasks.get(name))
  const edges = tasks.items.flatMap((x) =>
    x === t
      ? []
      : t.needs.includes(x.name)
        ? [{ x, label: tr('tasks.needs') }]
        : x.needs.includes(t.name)
          ? [{ x, label: tr('tasks.blocks') }]
          : t.related.includes(x.name) || x.related.includes(t.name)
            ? [{ x, label: tr('tasks.related') }]
            : [],
  )
  const all = tasks.items.filter(
    (x) =>
      x !== t &&
      !edges.some((e) => e.x === x) &&
      ('#' + taskId(x.name) + ' ' + x.title).toLowerCase().includes(q.toLowerCase()),
  )
  function connect(x: Task) {
    if (type === 'blocks') tasks.put({ ...x, needs: [...x.needs, t.name] })
    else if (type === 'needs') tasks.put({ ...t, needs: [...t.needs, x.name] })
    else tasks.put({ ...t, related: [...t.related, x.name] })
    set(false)
  }
  function unlink(x: Task) {
    const a = t.needs.includes(x.name) || t.related.includes(x.name) ? t : x
    const remove = (name: string) => name !== (a === t ? x : t).name
    tasks.put({ ...a, related: a.related.filter(remove), needs: a.needs.filter(remove) })
  }
  const sessions = new Set(t.runs.map((r) => r.client + ':' + (r.key || r.id)))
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
        {t.runs.map((r, i) => {
          const s = resolve(sources, r),
            mood = status(s)
          const number =
            t.runs.slice(i).filter((x) => x.key && x.key === r.key && x.client === r.client).length || 1
          return (
            <button
              key={r.id}
              data-mood={mood}
              className="ftRun"
              aria-pressed={manage && selected === r.id}
              onClick={() => actions.manage(t, r)}
            >
              <ClientIcon id={r.client} />
              <span>
                <b>{s?.title || r.title}</b>
                <small>
                  {names[r.client]} · {r.key?.slice(0, 10) || r.id.slice(0, 10)} · {tr('tasks.run')}{' '}
                  {number}
                </small>
              </span>
              <em>
                {mood === 'waiting'
                  ? tr('tasks.needsYou')
                  : mood === 'ended'
                    ? tr('tasks.finished')
                    : tr(`terminals.mood_${mood === 'unknown' ? 'open' : mood}`)}
              </em>
            </button>
          )
        })}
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
          <button className="ftText" onClick={() => set(true)}>
            <Plus /> {tr('tasks.linkTask')}
          </button>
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
        {edges.map(({ x, label }) => {
          const Icon = icons[x.state]
          return (
            <div className="ftEdge" key={x.name}>
              <button onClick={() => actions.pick(x.name)}>
                <small>{label}</small>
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
        <button className="ftText" onClick={() => actions.map(t)}>
          <Network />
          {tr('tasks.showOnMap')}
        </button>
      </section>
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
      <Properties t={t} change={change} />
      <Checklist t={t} change={change} />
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
export function TaskFile({ t, open, path }: { path: string; t: Task; open: () => void }) {
  const { t: tr } = useI18n()
  return (
    <section className="ftSection">
      <h3>{tr('tasks.taskFile')}</h3>
      <button className="ftPick" onClick={open}>
        <FileText />
        <code>
          {path}/{t.name}
        </code>
        <ChevronRight />
      </button>
    </section>
  )
}
