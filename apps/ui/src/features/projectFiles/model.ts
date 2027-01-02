import {
  filePlaces,
  type FileClash,
  type FileEdit,
  type FilePlace,
  type FileReason,
  type FilesLook,
  type WrittenFiles,
} from '@fledgent/contracts'
import { asking, blocking } from '../tasks/location'

export const places = filePlaces
/** In the folder of a project, and in the one for its skills. */
export const inFolder = '.fledgent/',
  skillFolder = 'skills/'
export const kinds = ['instructions', 'rules', 'skill', 'about'] as const
/** What stands out about a file. Only some of them wait for the user. */
export type FileState = 'outside' | 'both' | 'key' | 'missing' | 'waits' | 'link' | 'newer' | 'broken'
export type Row = {
  file: string
  kind: (typeof kinds)[number]
  count: number
  state?: FileState
  why?: FileReason
  line?: number
  edit?: FileEdit
  clash?: FileClash
  keys?: NonNullable<WrittenFiles['keys']>
}
/** Something about the whole folder, so its files have nothing more to say. */
export type Whole = { kind: 'away' | 'gone' | 'denied' | 'left' | 'stuck'; why: FileReason }

const own: Record<string, Row['kind']> = {
  'instructions.md': 'instructions',
  'rules.md': 'rules',
  'project.json': 'about',
}
const kindOf = (file: string) => own[file] ?? 'skill'
/** People read the instructions first, and the names of the fields last. */
const order = (row: Row) => kinds.indexOf(row.kind)
function stateOf(why: FileReason): FileState {
  if (why === 'both' || why === 'key' || why === 'missing' || why === 'link' || why === 'newer')
    return why
  return why === 'held' || why === 'busy' ? 'waits' : 'broken'
}
export function rowsOf({ all = [], differences, both, keys, edits }: WrittenFiles): Row[] {
  const rows = new Map(all.map((x): [string, Row] => [x.file, { ...x, kind: kindOf(x.file) }]))
  for (const edit of edits ?? []) {
    const { file } = edit
    rows.set(file, { count: 1, ...rows.get(file), file, kind: kindOf(file), state: 'outside', edit })
  }
  for (const { file, line, why } of differences) {
    // Nobody has to do anything about a file that is none of ours.
    if (!file || why === 'added') continue
    const own = keys?.filter((k) => k.file === file),
      clash = both?.find((x) => x.file === file),
      row = { count: 1, ...rows.get(file), file, kind: kindOf(file) }
    rows.set(file, { ...row, state: stateOf(why), why, line, ...(own?.length && { keys: own }), clash })
  }
  return [...rows.values()].sort((a, b) => order(a) - order(b) || a.file.localeCompare(b.file))
}
export function wholeOf({ differences }: WrittenFiles): Whole | undefined {
  const why = differences.find((d) => !d.file)?.why
  if (!why) return undefined
  const kind =
    why === 'missing'
      ? 'gone'
      : why === 'open'
        ? 'left'
        : why === 'away' || why === 'denied'
          ? why
          : ('stuck' as const)
  return { kind, why }
}
/** What needs the user, as opposed to what only happened. */
export const asks = ({ state }: Row) => !!state && state !== 'outside' && state !== 'waits'
/** The name of a skill, or of the file. */
export const nameOf = (file: string) => /^skills\/(.+)\/SKILL\.md$/.exec(file)?.[1] ?? file

/** What the source controls around a project say about leaving the files out. */
export type Controls = FilesLook['controls']
/** Without one, there is nothing that could leave the files out. */
export const canIgnore = (controls?: Controls) => !!controls?.length && !blocking(controls)
/** The names of those whose rule counts for more than this project. Each of them needs a yes. */
export const needsYes = (controls: Controls = []) => asking(controls).map((x) => x.name)
/**
 * The place in which a new project starts: in its folder, and only for the user. Without source control
 * nobody else sees the folder, and where that can't be done by itself Fledgent keeps the files.
 */
export function firstPlace(controls?: Controls): FilePlace {
  if (controls && !controls.length) return 'project'
  return canIgnore(controls) && !needsYes(controls).length ? 'ignored' : 'managed'
}
/** Where the tasks go that are in the same place. */
export const taskMode = { project: 'project', ignored: 'ignored', managed: 'private' } as const
