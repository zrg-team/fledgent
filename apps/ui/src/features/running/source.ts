import type { LivePlace, LiveSource, LiveSourceFile } from '@fledgent/contracts'
import type { Mood } from './containers'
import { linesOf } from './files'
import type { Session } from './model'

/** The log has an edit only when its command has ended, and a formatter can come right after it. */
const slack = 120000

export type Owned = { s: Session; files: LiveSourceFile[] }

/**
 * Which of the running sessions has written each changed file last. Its log says so for the tool that
 * edits files, and `by` for a command. What nobody can trace stays apart.
 */
export function byWhom(place: LivePlace, sessions: Session[]) {
  const last = new Map<string, { s: Session; at: number }>()
  for (const s of sessions) {
    if (s.ended) continue
    for (const f of s.files) {
      if ((f.tree ?? '') !== place.id) continue
      const known = last.get(f.path)
      if (!known || known.at < f.at) last.set(f.path, { s, at: f.at })
    }
  }
  const owned = new Map<string, Owned>()
  const rest: LiveSourceFile[] = []
  for (const f of place.files) {
    const command =
      f.by && sessions.find((s) => !s.ended && s.client === f.by!.client && s.key === f.by!.key)
    const edit = last.get(f.path) ?? (f.from ? last.get(f.from) : undefined)
    const s = command || (edit && (f.at === null || f.at <= edit.at + slack) ? edit.s : undefined)
    if (!s) {
      rest.push(f)
      continue
    }
    const group = owned.get(s.id)
    if (group) group.files.push(f)
    else owned.set(s.id, { s, files: [f] })
  }
  const groups = [...owned.values()].sort((a, b) => b.files.length - a.files.length)
  return { groups, rest }
}
/** What a session has written and nobody has committed. `tree` and `branch` are where most of it is. */
export type Uncommitted = {
  count: number
  more: number
  less: number
  tree: string
  branch: string | null
}
export function openFiles(seen: LiveSource | undefined, sessions: Session[]) {
  const out: Record<string, Uncommitted & { most: number }> = {}
  for (const { id: tree, branch, ...place } of seen?.places ?? [])
    for (const { s, files } of byWhom({ id: tree, branch, ...place }, sessions).groups) {
      const all = (out[s.id] ??= { count: 0, more: 0, less: 0, tree, branch, most: 0 })
      const { more, less } = linesOf(files)
      all.count += files.length
      all.more += more ?? 0
      all.less += less ?? 0
      if (files.length > all.most) Object.assign(all, { tree, branch, most: files.length })
    }
  return out
}
export const conflictsOf = (place: LivePlace) => place.files.filter((f) => f.how === 'conflict').length
/** Somebody has to finish what was begun there, or nobody can read it. */
export const sourceMood = (place: LivePlace): Mood =>
  place.doing || place.problem || conflictsOf(place) ? 'look' : 'off'
/** There is something to do or to know in this folder. */
const isOpen = (place: LivePlace) =>
  !place.id || place.changed > 0 || place.ahead > 0 || place.behind > 0 || sourceMood(place) === 'look'

/** The project, and the worktrees in which something is open or somebody works. */
export function placesToShow(seen: LiveSource, sessions: Session[]) {
  const busy = new Set(sessions.filter((s) => !s.ended).map((s) => s.tree))
  const front = seen.places.filter((p) => isOpen(p) || busy.has(p.id))
  return { front, quiet: seen.places.length + seen.left - front.length }
}
/** The commits of a folder that are not on the remote yet, and the others. */
export function splitCommits({ commits, ahead }: LivePlace) {
  const unsent = ahead ? commits.filter((c) => c.sent === false) : []
  return { unsent, others: unsent.length ? commits.filter((c) => c.sent !== false) : commits }
}
