import type { LiveFile } from '@fledgent/contracts'

export const fileOf = (path: string) => path.split('/').at(-1) ?? path
export const folderOf = (path: string) => path.split('/').slice(0, -1).join('/')

/** What the session itself has changed, without what a program wrote for it. */
export const ownOf = (files: LiveFile[]) => files.filter((f) => !f.made)

export type FileGroup = { key: string; kind: 'folder' | 'same' | 'made'; list: LiveFile[] }
/** Null when nobody knows the lines of any of them. */
export function linesOf(list: LiveFile[]) {
  const known = list.filter((f) => f.more !== null)
  const sum = (key: 'more' | 'less') =>
    known.length ? known.reduce((n, f) => n + (f[key] ?? 0), 0) : null
  return { more: sum('more'), less: sum('less') }
}
function size(list: LiveFile[]) {
  const { more, less } = linesOf(list)
  return (more ?? 0) + (less ?? 0)
}

/**
 * A long list of files in a few lines. What somebody has to read comes first, by folder. The same small
 * change in many files is one line, and what a program has written is the last one.
 */
export function groupsOf(files: LiveFile[]): FileGroup[] {
  const folders = new Map<string, LiveFile[]>(),
    same = new Map<string, LiveFile[]>()
  for (const f of files) {
    if (f.made) continue
    const [map, key] = f.same ? [same, f.same] : [folders, folderOf(f.path)]
    map.set(key, [...(map.get(key) ?? []), f])
  }
  const made = files.filter((f) => f.made)
  const group =
    (kind: FileGroup['kind']) =>
    ([key, list]: [string, LiveFile[]]): FileGroup => ({
      key,
      kind,
      list: list.toSorted((a, b) => size([b]) - size([a])),
    })
  return [
    ...[...folders].map(group('folder')).sort((a, b) => size(b.list) - size(a.list)),
    ...[...same].map(group('same')),
    ...(made.length ? [group('made')(['made', made])] : []),
  ]
}
