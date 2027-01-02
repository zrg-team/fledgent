import type { FileMarks, FileStatus } from '@fledgent/contracts'

const priority: Record<FileStatus, number> = {
  ignored: 0,
  untracked: 1,
  added: 2,
  renamed: 3,
  staged: 4,
  modified: 5,
  deleted: 6,
  conflict: 7,
}
export const badges: Record<FileStatus, string> = {
  ignored: '',
  untracked: 'U',
  added: 'A',
  renamed: 'R',
  staged: 'M',
  modified: 'M',
  deleted: 'D',
  conflict: '!',
}

/** Git reports ignored directories once. Other directories inherit their most important change. */
export function fileMarks(entries: FileMarks) {
  const marks = new Map(entries)
  for (const [path, mark] of entries) {
    if (mark === 'ignored') continue
    let end = path.lastIndexOf('/')
    while (end > 0) {
      const parent = path.slice(0, end)
      const old = marks.get(parent)
      if (old && priority[old] >= priority[mark]) break
      marks.set(parent, mark)
      end = path.lastIndexOf('/', end - 1)
    }
  }
  return (path: string) => {
    if (!marks.size) return
    const mark = marks.get(path)
    if (mark) return mark
    let end = path.lastIndexOf('/')
    while (end > 0) {
      if (marks.get(path.slice(0, end)) === 'ignored') return 'ignored'
      end = path.lastIndexOf('/', end - 1)
    }
    return undefined
  }
}
