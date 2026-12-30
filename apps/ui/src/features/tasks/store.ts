import { useEffect, useSyncExternalStore } from 'react'
import type { TaskLocation, WorkFile } from '@fledgent/contracts'
import { demo, workFiles } from '../../services/api'
import { locationOf, useTaskLocation } from './location'
import { type Handoff, type Task, readNote, readTask, noteMarkdown, taskMarkdown } from './model'

type Area = 'tasks' | 'handoffs'
type RecordOf<A extends Area> = A extends 'tasks' ? Task : Handoff
const samples = new Map<string, Map<string, WorkFile>>()
// A single writer per folder survives navigation. While saving, coalesce later edits
// to the same file and submit them against the revision returned by the first write.
export class Folder<A extends Area> {
  path = ''
  items: RecordOf<A>[] = []
  versions = new Map<string, string>()
  original = new Map<string, string>()
  pending = new Set<string>()
  private stamp?: string
  private busy = false
  private loading = false
  private timer?: number
  private serial = 0
  error: '' | 'tasks.readError' | 'tasks.saveError' = ''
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
  private sample() {
    const key = this.id + '|' + this.path
    if (!samples.has(key)) samples.set(key, new Map())
    return samples.get(key)!
  }
  async load(force = false) {
    if (this.loading || this.pending.size || this.busy || (this.error && !force)) return
    this.loading = true
    const start = this.serial
    try {
      const settings = await locationOf(this.id)
      if (this.area === 'tasks' && settings.location.mode === 'off') return
      this.path = this.area === 'tasks' ? settings.path : settings.handoffs
      const result = demo
        ? { stamp: 'demo', files: this.loaded && !force ? undefined : [...this.sample().values()] }
        : await workFiles.read(this.id, this.area, force ? undefined : this.stamp)
      if (start !== this.serial || this.pending.size || !result.files) return
      this.stamp = result.stamp
      this.invalid = []
      // A changed folder stamp can mean just one file was edited. Keep the
      // parsed Markdown for identical bytes. Explicit reload must discard drafts.
      const cached = new Map(this.items.map((item) => [item.name, item]))
      this.versions.clear()
      this.items = result.files
        .flatMap((file) => {
          this.versions.set(file.name, file.revision)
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
        .sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }))
      this.error = ''
      this.loaded = true
      this.emit()
    } catch {
      this.error = 'tasks.readError'
      this.emit()
    } finally {
      this.loading = false
    }
  }
  get = (name?: string) => this.items.find((x) => x.name === name)
  text = (item: RecordOf<A>) => ('body' in item ? noteMarkdown(item) : taskMarkdown(item))
  put = (item: RecordOf<A>, immediate = false) => {
    if (!this.loaded || this.invalid.includes(item.name)) return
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
    if (this.busy || this.error || !this.pending.size) return
    this.busy = true
    try {
      while (this.pending.size) {
        const name = this.pending.values().next().value!
        const item = this.get(name)!
        const text = this.text(item)
        const file = { name, text, revision: this.versions.get(name) ?? '' }
        const revision = demo
          ? String(Date.now())
          : await workFiles.write(this.id, this.area, this.path, file)
        if (demo) this.sample().set(name, { name, text, revision })
        this.versions.set(name, revision)
        if (this.get(name) === item) {
          this.pending.delete(name)
          this.items = this.items.map((x) => (x === item ? { ...x, raw: text } : x))
        }
        this.stamp = undefined
      }
    } catch {
      this.error = 'tasks.saveError'
    } finally {
      this.busy = false
      this.emit()
    }
  }
}
const folders = new Map<string, Folder<Area>>()
export function filesFor<A extends Area>(id: string, area: A, location?: TaskLocation): Folder<A> {
  const key = JSON.stringify([id, area, area === 'tasks' ? location : null])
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
export function taskPath(files: Folder<'tasks'>, task: Task) {
  return files.path.replaceAll('\\', '/').replace(/\/$/, '') + '/' + task.name
}
