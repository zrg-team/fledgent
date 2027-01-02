import { useEffect, useSyncExternalStore } from 'react'
import type { TaskLocation, WorkFile } from '@fledgent/contracts'
import { demo, workFiles } from '../../services/api'
import { clearAway, saveImages } from './images'
import { exclusionProblem, inProject, locationOf, useTaskLocation } from './location'
import {
  blocked,
  boardFile,
  boardMarkdown,
  initialColumns,
  filename,
  imagesIn,
  taskId,
  orderedCards,
  readBoard,
  unplaced,
  type Column,
  type TagColor,
  type Handoff,
  type Task,
  readNote,
  readTask,
  withoutTask,
  noteMarkdown,
  taskMarkdown,
} from './model'

type Area = 'tasks' | 'handoffs'
type RecordOf<A extends Area> = A extends 'tasks' ? Task : Handoff
const samples = new Map<string, Map<string, WorkFile>>()
function sample(id: string, path: string) {
  const key = id + '|' + path
  if (!samples.has(key)) samples.set(key, new Map())
  return samples.get(key)!
}

/** A read-only view for reports. Never open a writer or poll a board for analytics. */
export async function taskFiles(id: string) {
  const settings = await locationOf(id)
  if (settings.location.mode === 'off') return
  if (demo) return [...sample(id, settings.path).values()]
  const { files } = await workFiles.read(id, 'tasks')
  if (!files) throw Error('tasks.readError')
  return files
}

// A single writer per folder survives navigation. While saving, coalesce later edits
// to the same file and submit them against the revision returned by the first write.
export class Folder<A extends Area> {
  path = ''
  items: RecordOf<A>[] = []
  columns = initialColumns
  colors = new Map<string, TagColor>()
  order: string[] = []
  private boardText?: string
  versions = new Map<string, string>()
  original = new Map<string, string>()
  pending = new Set<string>()
  /** Images that an edit took out of a task. Their files go once everything is saved. */
  private dropped = new Set<string>()
  private stamp?: string
  private busy?: Promise<void>
  private loading?: Promise<void>
  private timer?: number
  private serial = 0
  error: '' | 'tasks.readError' | 'tasks.saveError' | NonNullable<ReturnType<typeof exclusionProblem>> = ''
  invalid: string[] = []
  loaded = false

  constructor(
    readonly id: string,
    readonly area: A,
  ) {}
  listeners = new Set<() => void>()
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  snapshot = () => this.serial
  emit() {
    this.serial++
    this.listeners.forEach((fn) => fn())
  }
  // Status prompts can arrive during a background refresh or a save. Join the current request.
  async load(force = false) {
    if (this.loading) return this.loading
    if (this.pending.size || this.busy || (this.error && !force)) return
    return (this.loading = this.read(force))
  }
  private async read(force: boolean) {
    const start = this.serial
    try {
      const settings = await locationOf(this.id)
      if (this.area === 'tasks' && settings.location.mode === 'off') return
      this.path = this.area === 'tasks' ? settings.path : settings.handoffs
      const result = demo
        ? {
            stamp: 'demo',
            files: this.loaded && !force ? undefined : [...sample(this.id, this.path).values()],
          }
        : await workFiles.read(this.id, this.area, force ? undefined : this.stamp)
      if (start !== this.serial || this.pending.size || !result.files) return
      this.stamp = result.stamp
      this.invalid = []
      // A changed folder stamp can mean just one file was edited. Keep the
      // parsed Markdown for identical bytes. Explicit reload must discard drafts.
      const cached = new Map(this.items.map((item) => [item.name, item]))
      this.versions.clear()
      this.columns = initialColumns
      this.colors = new Map()
      this.order = []
      this.boardText = undefined
      this.items = result.files.flatMap((file) => {
        this.versions.set(file.name, file.revision)
        if (this.area === 'tasks' && file.name === boardFile) {
          try {
            const board = readBoard(file.text)
            this.columns = board.columns
            this.colors = board.colors
            this.order = board.order
            this.boardText = file.text
          } catch {
            this.invalid.push(file.name)
          }
          return []
        }
        const previous = cached.get(file.name)
        if (!force && previous?.raw === file.text) return [previous]
        if (!this.original.has(file.name)) this.original.set(file.name, file.text)
        try {
          return [(this.area === 'tasks' ? readTask(file) : readNote(file)) as RecordOf<A>]
        } catch {
          this.invalid.push(file.name)
          return []
        }
      })
      this.items = orderedCards(this.items, this.order)
      // Tasks copied from another board may have statuses we have never seen.
      const known = new Set(this.columns.map((c) => c.id))
      for (const task of this.items) {
        if (!('state' in task) || known.has(task.state)) continue
        this.columns = [...this.columns, { id: task.state, title: task.state, stage: 'todo' }]
        known.add(task.state)
      }
      this.error = ''
      this.loaded = true
      this.emit()
    } catch {
      this.error = 'tasks.readError'
      this.emit()
    } finally {
      this.loading = undefined
    }
  }
  get = (name?: string) => this.items.find((x) => x.name === name)
  text = (item: RecordOf<A>) => ('body' in item ? noteMarkdown(item) : taskMarkdown(item))
  blocked(this: Folder<'tasks'>, task: Task) {
    return blocked(task, this.items, this.columns)
  }
  setOrder = (order: string[]) => {
    if (this.area !== 'tasks' || !this.loaded || this.invalid.includes(boardFile)) return
    this.order = order
    this.items = orderedCards(this.items, order)
    this.saveBoard()
  }
  setColor = (tag: string, color: TagColor) => {
    if (this.area !== 'tasks' || !this.loaded || this.invalid.includes(boardFile)) return
    this.colors = new Map(this.colors).set(tag.toLowerCase(), color)
    this.saveBoard()
  }
  setColumns = (columns: Column[]) => {
    if (this.area !== 'tasks' || !this.loaded || this.invalid.includes(boardFile)) return
    this.columns = columns
    // Save displaced cards first. A failed write must never silently orphan a task.
    const ids = new Set(columns.map((c) => c.id))
    this.items = this.items.map((t) => {
      if (!('state' in t) || ids.has(t.state)) return t
      this.pending.add(t.name)
      return { ...t, state: unplaced.id }
    })
    this.saveBoard()
  }
  private saveBoard() {
    this.pending.delete(boardFile)
    this.pending.add(boardFile)
    this.emit()
    void this.flush()
  }
  private drop(before: RecordOf<A> | undefined, after: RecordOf<A>) {
    if (!before || !('checks' in before && 'checks' in after)) return
    const left = imagesIn(after)
    for (const src of imagesIn(before)) if (!left.includes(src)) this.dropped.add(src)
  }
  put = (item: RecordOf<A>, immediate = false) => {
    if (!this.loaded || this.invalid.includes(item.name)) return
    this.drop(this.get(item.name), item)
    this.items = this.get(item.name)
      ? this.items.map((x) => (x.name === item.name ? item : x))
      : [item, ...this.items]
    if (!this.original.has(item.name)) this.original.set(item.name, '')
    this.pending.add(item.name)
    this.emit()
    clearTimeout(this.timer)
    if (immediate) void this.flush()
    else this.timer = window.setTimeout(() => void this.flush(), 250)
  }
  /** Change a batch of existing cards in one pass. The usual revision checks still apply per file. */
  putMany = (items: RecordOf<A>[]) => {
    if (!this.loaded || !items.length) return
    const changed = new Map(items.map((item) => [item.name, item]))
    this.items = this.items.map((item) => {
      const replacement = changed.get(item.name)
      if (!replacement) return item
      this.drop(item, replacement)
      this.pending.add(item.name)
      return replacement
    })
    this.emit()
    clearTimeout(this.timer)
    void this.flush()
  }
  /** Moves a task to the trash, and takes its name out of the board and the other tasks. */
  async remove(this: Folder<'tasks'>, name: string) {
    clearTimeout(this.timer)
    // Its last edits go along, so that it comes back whole.
    await this.flush()
    if (this.error) throw Error('tasks.saveError')
    const gone = demo
      ? Promise.resolve(void sample(this.id, this.path).delete(name))
      : workFiles.removeTask(this.id, this.path, name, this.versions.get(name) ?? '')
    // Until it is gone nothing is saved, and a look at the folder from before no longer counts.
    this.busy = gone.then(
      () => undefined,
      () => undefined,
    )
    this.emit()
    try {
      await gone
      this.items = this.items.filter((task) => task.name !== name)
      for (const known of [this.versions, this.original, this.pending]) known.delete(name)
    } finally {
      this.busy = undefined
      this.stamp = undefined
      this.emit()
      // What was edited meanwhile.
      void this.flush()
    }
    if (this.order.includes(name)) this.setOrder(this.order.filter((x) => x !== name))
    this.putMany(withoutTask(this.items, name))
  }
  retry = () => {
    this.error = ''
    this.emit()
    if (this.pending.size) void this.flush()
    else void this.load(true)
  }
  discard = () => {
    if (!this.busy) {
      this.pending.clear()
      this.error = ''
      this.emit()
      void this.load(true)
    }
  }
  async flush() {
    if (this.busy) return this.busy
    if (this.error || !this.pending.size) return
    return (this.busy = Promise.resolve().then(() => this.write()))
  }
  private async write() {
    try {
      while (this.pending.size || this.dropped.size) {
        const name = this.pending.values().next().value
        if (!name) {
          // The files say now what still shows the image. One that cannot be deleted just stays.
          const src = this.dropped.values().next().value!
          this.dropped.delete(src)
          await clearAway(this, src).catch(() => undefined)
          continue
        }
        const item = this.get(name)
        if (item && 'checks' in item) await saveImages(this, item)
        const { columns, colors, order } = this
        const isBoard = name === boardFile
        const text = isBoard ? boardMarkdown(columns, this.boardText, colors, order) : this.text(item!)
        const file = { name, text, revision: this.versions.get(name) ?? '' }
        const revision = demo
          ? String(Date.now())
          : await workFiles.write(this.id, this.area, this.path, file)
        if (demo) sample(this.id, this.path).set(name, { name, text, revision })
        this.versions.set(name, revision)
        if (isBoard) {
          this.boardText = text
          if (this.columns === columns && this.colors === colors && this.order === order)
            this.pending.delete(name)
        } else if (item && this.get(name) === item) {
          this.pending.delete(name)
          this.items = this.items.map((x) => (x === item ? { ...x, raw: text } : x))
        }
        this.stamp = undefined
      }
    } catch (e) {
      this.error = exclusionProblem(e) ?? 'tasks.saveError'
    } finally {
      this.busy = undefined
      this.emit()
    }
  }
}
const folders = new Map<string, Folder<Area>>()
export function filesFor<A extends Area>(id: string, area: A, location?: TaskLocation): Folder<A> {
  // The two project modes share files, pending edits and conflict detection.
  const destination = inProject(location) ? 'project' : location
  const key = JSON.stringify([id, area, area === 'tasks' ? destination : null])
  if (!folders.has(key)) folders.set(key, new Folder(id, area))
  return folders.get(key) as Folder<A>
}
export function useFiles<A extends Area>(id: string, area: A, active = true) {
  const location = useTaskLocation(id)
  const files = filesFor(id, area, location)
  useSyncExternalStore(files.subscribe, files.snapshot)
  const on = !!location && active && (area === 'handoffs' || location.mode !== 'off')
  useEffect(() => {
    if (!on) return
    void files.load()
    const update = () => {
      if (!document.hidden) void files.load()
    }
    const exit = (e: BeforeUnloadEvent) => {
      if (files.pending.size) {
        void files.flush()
        e.preventDefault()
        e.returnValue = true
      }
    }
    const timer = window.setInterval(update, 5000)
    window.addEventListener('focus', update)
    window.addEventListener('beforeunload', exit)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', update)
      window.removeEventListener('beforeunload', exit)
      void files.flush()
    }
  }, [files, on])
  return files
}
export function nextTaskName(tasks: Folder<'tasks'>) {
  const names = [...tasks.versions.keys(), ...tasks.items.map((t) => t.name)]
  return filename(names.reduce((max, x) => Math.max(max, taskId(x) || 0), 0) + 1)
}
export function taskPath(files: Folder<'tasks'>, task: Task) {
  return files.path.replaceAll('\\', '/').replace(/\/$/, '') + '/' + task.name
}
