import { completed, uniqueLabels, type Task } from './model'
import type { Folder } from './store'

export type Assignment = { task: string; member: string }

type Tasks = Pick<Folder<'tasks'>, 'items' | 'columns' | 'putMany' | 'get'>
type Edit = { before: string[]; after: string[] }

/** Only owners change. Even an immediate Undo must leave newer edits to the title, history and columns alone. */
function editOwners(tasks: Tasks, edit: (t: Task) => string[] | undefined) {
  const changed = new Map<string, Edit>()
  const drafts: Task[] = []
  for (const t of tasks.items) {
    if (completed(t, tasks.columns)) continue
    const names = edit(t)
    if (!names) continue
    const owners = uniqueLabels(names)
    if (owners.length === t.owners.length && owners.every((x, i) => x === t.owners[i])) continue
    changed.set(t.name, { before: t.owners, after: owners })
    drafts.push({ ...t, owners })
  }
  tasks.putMany(drafts)
  return () => {
    const restore: Task[] = []
    for (const [name, { before, after }] of changed) {
      const current = tasks.get(name)
      if (!current || completed(current, tasks.columns)) continue
      // Restore just our changes, even if somebody has added another co-owner in the meantime.
      const added = after.filter((x) => !before.includes(x))
      if (added.some((x) => !current.owners.includes(x))) continue
      const owners = current.owners.filter((x) => !added.includes(x))
      before.forEach((x, i) => {
        if (!after.includes(x)) owners.splice(i, 0, x)
      })
      restore.push({ ...current, owners: uniqueLabels(owners) })
    }
    tasks.putMany(restore)
    changed.clear()
  }
}

export function assignMembers(tasks: Tasks, rows: Assignment[]) {
  const byTask = new Map<string, string[]>()
  for (const { task, member } of rows) {
    if (!member.trim()) continue
    const owners = byTask.get(task) ?? []
    owners.push(member)
    byTask.set(task, owners)
  }
  return editOwners(tasks, (t) => {
    const names = byTask.get(t.name)
    return names && [...t.owners, ...names]
  })
}

export function renameMember(tasks: Tasks, name: string, next?: string) {
  const key = name.toLowerCase()
  return editOwners(tasks, (t) => {
    const at = t.owners.findIndex((o) => o.toLowerCase() === key)
    if (at < 0) return
    const owners = t.owners.slice()
    if (next) owners[at] = next
    else owners.splice(at, 1)
    return owners
  })
}
