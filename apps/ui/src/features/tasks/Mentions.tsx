import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { above } from '../../lib/above'
import { Brain, FileText, Folder, GraduationCap, ListChecks, SquareTerminal } from 'lucide-react'
import type { EditorView } from 'prosemirror-view'
import { useI18n } from '../../i18n/I18nProvider'
import { kitOf } from '../../lib/kit'
import { want } from '../../lib/wanted'
import { finder, memory } from '../../services/api'
import { askFor } from '../memory/store'
import { useTyped } from '../search/useTyped'
import { names } from '../../lib/clients'
import { taskId, type Run } from './model'
import { type Work, openSource } from './work'
import { kinds, type Kind, type Mention } from './richText'

const icons = {
  file: FileText,
  folder: Folder,
  session: SquareTerminal,
  memory: Brain,
  task: ListChecks,
  skill: GraduationCap,
}
const sessionId = (r: Run) => r.client + '/' + (r.key || r.id)
type Item = Mention & { extra?: string }

export function follow(w: Work, kind: string, id: string, pick: (name: string) => void) {
  const { ctx } = w
  if (kind === 'task' && w.tasks.get(id)) return pick(id)
  if (
    (kind === 'file' || kind === 'folder') &&
    !/(^[/\\]|^[a-z]:|(?:^|[/\\])\.\.(?:[/\\]|$))/i.test(id)
  ) {
    ctx.go('files')
    return want('file', {
      project: w.id,
      path: kind === 'folder' ? id + '/' : id,
    })
  }
  if (kind === 'session') {
    const s = w.sources.find((x) => sessionId(x) === id || x.client + '/' + x.id === id)
    if (s) return openSource(ctx, s)
  }
  if (kind === 'skill' && kitOf(ctx.a).skills.some((x) => x.id === id)) {
    ctx.go('skills')
    return want('skill', id)
  }
  if (kind === 'memory') {
    askFor({ open: id })
    return ctx.go('memory')
  }
  return false
}

export type Trigger = { from: number; text: string }
export function trigger(view: EditorView): Trigger | undefined {
  const { empty, $from } = view.state.selection
  if (
    !empty ||
    $from.parent.type.spec.code ||
    $from.marks().some((m) => m.type.spec.code || m.type.name === 'link')
  )
    return
  const before = $from.parent.textBetween(
    Math.max(0, $from.parentOffset - 202),
    $from.parentOffset,
    undefined,
    '\ufffc',
  )
  const m = /(?:^|[\s([{])@([^@\n\ufffc]{0,200})$/.exec(before)
  return m ? { from: $from.pos - 1 - m[1].length, text: m[1] } : undefined
}

export function anchored(el: HTMLElement, view: EditorView, pos: number) {
  function place() {
    if (view.isDestroyed || pos > view.state.doc.content.size) return
    const rect = view.coordsAtPos(pos)
    const { offsetWidth: width, offsetHeight: height } = el
    const top = rect.bottom + 7 + height <= innerHeight - 8 ? rect.bottom + 7 : rect.top - 7 - height
    el.style.left = Math.max(8, Math.min(rect.left - 8, innerWidth - width - 8)) + 'px'
    el.style.top = Math.max(8, Math.min(top, innerHeight - height - 8)) + 'px'
  }
  place()
  const watch = new ResizeObserver(place)
  watch.observe(el)
  window.addEventListener('resize', place)
  document.addEventListener('scroll', place, true)
  return () => {
    watch.disconnect()
    window.removeEventListener('resize', place)
    document.removeEventListener('scroll', place, true)
  }
}

export function Mentions({
  w,
  view,
  at,
  current,
  keys,
  dismiss,
}: {
  w: Work
  view: EditorView
  at: Trigger
  current: string
  keys: RefObject<((e: KeyboardEvent) => boolean) | undefined>
  dismiss: () => void
}) {
  const { t } = useI18n()
  const labels = {
    all: t('tasks.mentionAll'),
    file: t('search.group_files'),
    folder: t('tasks.mentionFolders'),
    session: t('search.group_sessions'),
    task: t('app.page_tasks'),
    memory: t('search.group_memory'),
    skill: t('app.page_skills'),
  }
  const [filter, filterBy] = useState<Kind | 'all'>('all')
  const [selected, select] = useState<string>()
  const box = useRef<HTMLDivElement>(null)
  const list = useId()
  const q = at.text.trim().toLowerCase(),
    scope = w.id + ' ' + q
  const show = (kind: Kind) => filter === 'all' || filter === kind
  const files = useTyped(
    show('file') || show('folder') ? scope : undefined,
    () => finder.files({ project: w.id, text: q, count: 24 }),
    { wait: 70, again: (x) => x.reading },
  )
  const memories = useTyped(
    show('memory') ? scope : undefined,
    async () =>
      q
        ? (await memory.find({ text: q, place: w.id, count: 24 })).list
        : ((await memory.place(w.id))?.list.slice(0, 24) ?? []),
    { wait: 70 },
  )
  const groups: Record<Kind, Item[]> = {
    file: [],
    folder: [],
    task: [],
    session: [],
    memory: [],
    skill: [],
  }
  const terms = q.split(/\s+/)
  function add(kind: Kind, id: string, label: string, extra?: string, matched = false) {
    if (!show(kind) || !label || groups[kind].length >= 24) return
    const text = (label + ' ' + id + ' ' + (extra || '')).toLowerCase()
    if (!matched && !terms.every((x) => text.includes(x))) return
    groups[kind].push({ kind, id, label: label.replace(/\s+/g, ' ').trim(), extra })
  }
  for (const x of files.value?.list ?? [])
    if (x.project === w.id) add('file', x.path, x.path.split(/[/\\]/).pop()!, x.path, true)
  for (const x of files.value?.folders?.list ?? [])
    if (x.project === w.id) add('folder', x.path, x.path.split('/').pop()! + '/', x.path + '/', true)
  for (const x of w.sources) add('session', sessionId(x), x.title, names[x.client])
  for (const x of memories.value ?? []) add('memory', x.id, x.title, undefined, true)
  for (const x of w.tasks.items)
    if (x.name !== current) add('task', x.name, x.title, '#' + taskId(x.name))
  for (const x of kitOf(w.ctx.a).skills) add('skill', x.id, x.name)
  const pathQuery = q.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '')
  const score = (x: Item) => {
    const name = x.label.toLowerCase()
    const path = x.kind === 'file' || x.kind === 'folder' ? x.id.toLowerCase() : ''
    const exact = pathQuery && (path === pathQuery || (x.kind === 'folder' && name === pathQuery + '/'))
    const prefix = name.startsWith(q) || (path && path.startsWith(pathQuery))
    return (exact || name === q ? 0 : prefix ? 1 : 2) * 100 + groups[x.kind].indexOf(x)
  }
  const rows = kinds
    .flatMap((k) => groups[k])
    .sort((a, b) => score(a) - score(b))
    .slice(0, 24)
  const key = (x: Item) => x.kind + ':' + x.id
  const index = Math.max(
    0,
    rows.findIndex((r) => key(r) === selected),
  )
  const busy = files.asking || files.value?.reading || memories.asking
  function choose(item: Item) {
    const { state } = view
    const node = state.schema.nodes.mention.create(
      item.kind === 'folder' ? { ...item, label: item.id + '/' } : item,
    )
    dismiss()
    const tr = state.tr.replaceWith(at.from, state.selection.from, node)
    if (!/^\s/.test(state.selection.$from.nodeAfter?.text || '')) tr.insertText(' ', at.from + 1)
    view.dispatch(tr.scrollIntoView())
    view.focus()
  }
  useLayoutEffect(
    () => anchored(box.current!, view, at.from + at.text.length + 1),
    [view, at.from, at.text],
  )
  useEffect(() => select(undefined), [q, filter])
  useLayoutEffect(() => {
    const active = list + '-' + index
    const editor = view.dom
    editor.setAttribute('aria-controls', list)
    if (rows.length) editor.setAttribute('aria-activedescendant', active)
    const option = document.getElementById(active)
    if (option) option.scrollIntoView({ block: 'nearest' })
    keys.current = (e) => {
      if (e.key === 'Escape') dismiss()
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (rows.length)
          select(key(rows[(index + rows.length + (e.key === 'ArrowDown' ? 1 : -1)) % rows.length]))
      } else if ((e.key === 'Tab' || e.key === 'Enter') && rows[index]) choose(rows[index])
      else return false
      return true
    }
    return () => {
      keys.current = undefined
      editor.removeAttribute('aria-controls')
      editor.removeAttribute('aria-activedescendant')
    }
  })
  return createPortal(
    <div className="ftSuggestions" ref={box} onMouseDown={(e) => e.preventDefault()}>
      <div className="ftKinds">
        {(['all', ...kinds] as const).map((k) => (
          <button
            key={k}
            type="button"
            tabIndex={-1}
            aria-pressed={filter === k}
            onClick={() => filterBy(k)}
          >
            {labels[k]}
          </button>
        ))}
      </div>
      <div role="listbox" id={list} aria-label={t('tasks.mentions')}>
        {rows.map((row, i) => {
          const Icon = icons[row.kind]
          return (
            <button
              type="button"
              role="option"
              key={key(row)}
              id={list + '-' + i}
              tabIndex={-1}
              aria-selected={i === index}
              onClick={() => choose(row)}
              title={row.extra || row.label}
            >
              <Icon />
              <span className="cut">{row.label}</span>
              <small className="cut">
                {row.extra && row.extra !== row.label ? row.extra : labels[row.kind]}
              </small>
            </button>
          )
        })}
        {!rows.length && <p role="status">{t(busy ? 'tasks.looking' : 'tasks.noMentions')}</p>}
      </div>
    </div>,
    above(),
  )
}
