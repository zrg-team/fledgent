import type { LiveFile } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'

export const fileOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
export const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))

/** What the session itself has changed, without what a program wrote for it. */
export const ownOf = (files: LiveFile[]) => files.filter((f) => !f.made)

/** Generated files stay available even if they are the only result. */
export function fileSummary(files: LiveFile[], t: Translator) {
  const own = ownOf(files)
  const title = own.length
    ? t('running.files', { count: own.length })
    : t('running.fileCount', { count: files.length })
  return { own, title, lines: linesOf(own.length ? own : files) }
}

export type FileGroup = { key: string; kind: 'folder' | 'same' | 'made'; list: LiveFile[] }
/** A picture or an unreadable file contributes neither a zero nor an exact line count. */
export function linesOf(list: Pick<LiveFile, 'more' | 'less'>[]) {
  let more = 0,
    less = 0,
    known = 0
  for (const f of list) {
    if (f.more === null || f.less === null) continue
    more += f.more
    less += f.less
    known++
  }
  return {
    more: known ? more : null,
    less: known ? less : null,
    partial: known > 0 && known < list.length,
  }
}

const size = (f: LiveFile) => (f.more ?? 0) + (f.less ?? 0)

/**
 * A long list of files in a few lines. What somebody has to read comes first, by folder. The same small
 * change in many files is one line, and what a program has written is the last one.
 */
export function groupsOf(files: LiveFile[]): FileGroup[] {
  const folders = new Map<string, LiveFile[]>(),
    same = new Map<string, LiveFile[]>()
  const made: LiveFile[] = []
  for (const f of files) {
    if (f.made) {
      made.push(f)
      continue
    }
    const [map, key] = f.same ? [same, f.same] : [folders, folderOf(f.path)]
    const list = map.get(key)
    if (list) list.push(f)
    else map.set(key, [f])
  }
  const group =
    (kind: FileGroup['kind']) =>
    ([key, list]: [string, LiveFile[]]) => ({
      key,
      kind,
      list: list.sort((a, b) => size(b) - size(a)),
      total: list.reduce((n, f) => n + size(f), 0),
    })
  return [
    ...[...folders].map(group('folder')).sort((a, b) => b.total - a.total),
    ...[...same].map(group('same')),
    ...(made.length ? [group('made')(['made', made])] : []),
  ]
}

/** The arrows in a file follow the same order as the list beside the map. */
export const plainList = (files: LiveFile[]) => files.length <= 6
export const orderedFiles = (files: LiveFile[]) =>
  plainList(files) ? files : groupsOf(files).flatMap((g) => g.list)
