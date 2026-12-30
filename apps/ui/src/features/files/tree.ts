import type { FolderPage } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'

export const pageSize = 1024
export const join = (base: string, name: string) => (base ? base + '/' + name : name)
type Read = (path: string, from: number, around?: string, fresh?: boolean) => Promise<FolderPage>

export class Branch {
  children = new Map<number, Branch>()
  pages = new Map<number, string[]>()
  pending = new Set<number>()
  problem?: Text
  stamp?: string
  count = 0
  folders = 0
  parent = -1
  depth: number
  constructor(readonly path: string) {
    this.depth = path ? path.split('/').length + 1 : 1
  }
  name(index: number) {
    return this.pages.get(Math.floor(index / pageSize))?.[index % pageSize]
  }
}

type Range = { dir: Branch; offset: number; first: number }

/** Each run of siblings occupies one range, regardless of how many names have loaded.
 * Expansion touches only the open folders. Neither building nor querying the tree recurses. */
export function outline(root: Branch) {
  const ranges: Range[] = []
  let length = 0
  const stack = [{ dir: root, first: 0, end: -1 }]
  while (stack.length) {
    const { dir, first, end } = stack.pop()!
    if (end >= 0) {
      if (first < end) {
        ranges.push({ dir, first, offset: length })
        length += end - first
      }
      continue
    }
    dir.parent = length - 1
    let until = Math.max(dir.count, 1)
    for (const [index, child] of [...dir.children].sort(([a], [b]) => b - a)) {
      stack.push({ dir, first: index + 1, end: until }, { dir: child, first: 0, end: -1 })
      until = index + 1
    }
    stack.push({ dir, first: 0, end: until })
  }
  function row(at: number) {
    let low = 0,
      high = ranges.length
    while (low + 1 < high) {
      const mid = (low + high) >>> 1
      if (ranges[mid].offset <= at) low = mid
      else high = mid
    }
    const { dir, first, offset } = ranges[low]
    const index = first + at - offset
    const name = dir.name(index)
    return { dir, index, name, path: name && join(dir.path, name), folder: index < dir.folders }
  }
  return { length, row, ranges }
}

export class Tree {
  root = new Branch('')
  visible = outline(this.root)
  private listeners = new Set<() => void>()
  private generation = 0
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  snapshot = () => this.visible
  constructor(private read: Read) {}
  private draw() {
    this.visible = outline(this.root)
    for (const listener of this.listeners) listener()
  }
  async load(dir: Branch, page = 0, around?: string, fresh = false) {
    const pending = dir.pending
    if (pending.has(page) && !around) return
    pending.add(page)
    try {
      const result = await this.read(dir.path, page * pageSize, around, fresh)
      if (pending !== dir.pending) return
      if (fresh || dir.stamp !== result.stamp) {
        // A directory update can shift all the row numbers. Keep expansions by name.
        const children = new Map<number, Branch>()
        for (const child of dir.children.values()) {
          const at = result.names.indexOf(child.path.slice(child.path.lastIndexOf('/') + 1))
          if (at >= 0 && result.from + at < result.folders) children.set(result.from + at, child)
        }
        dir.children = children
        dir.pages.clear()
        // On first open a root listing and a reveal can be in flight together.
        // Only a change to an existing snapshot invalidates its outstanding reads.
        if (dir.stamp !== undefined) dir.pending = new Set()
      }
      dir.stamp = result.stamp
      dir.problem = undefined
      dir.count = result.total
      dir.folders = result.folders
      dir.pages.set(result.from / pageSize, result.names)
      // Only visible pages need to stay in the window.
      if (dir.pages.size > 12) dir.pages.delete(dir.pages.keys().next().value!)
      this.draw()
      return result.index
    } catch (error) {
      if (pending !== dir.pending) return
      dir.problem = toText(error)
      this.draw()
      return undefined
    } finally {
      pending.delete(page)
    }
  }
  toggle(dir: Branch, index: number) {
    this.generation++
    if (!dir.children.delete(index)) {
      const child = new Branch(join(dir.path, dir.name(index)!))
      dir.children.set(index, child)
      void this.load(child)
    }
    this.draw()
  }
  collapse() {
    this.generation++
    this.root.children.clear()
    this.draw()
  }
  /** A match can be in a directory that has never been opened. */
  async reveal(path: string) {
    const mine = ++this.generation
    const parts = path.split('/')
    let dir = this.root
    for (const [depth, name] of parts.entries()) {
      let index: number | undefined
      for (const [page, names] of dir.pages) {
        const i = names.indexOf(name)
        if (i >= 0) {
          index = page * pageSize + i
          break
        }
      }
      index ??= await this.load(dir, 0, name)
      if (mine !== this.generation || index === undefined || index < 0) return
      if (depth === parts.length - 1) {
        this.draw()
        const range = this.visible.ranges.findLast((r) => r.dir === dir && r.first <= index!)
        return range && range.offset + index - range.first
      }
      if (index >= dir.folders) return
      const child = dir.children.get(index) ?? new Branch(join(dir.path, name))
      dir.children.set(index, child)
      dir = child
    }
    return undefined
  }
}
