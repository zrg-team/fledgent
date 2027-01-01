import type { WorkFile } from '@fledgent/contracts'
import { breath, slice } from '../../lib/breath'
import { boardFile, initialColumns, readBoard, readTask, taskId } from '../tasks/model'
import { outcome, type Outcome } from './outcomes'

// A board arrives as one batch of Markdown. Give input and paint a turn between
// short slices, and discard each parsed task as soon as we have its evidence.
export async function readOutcomes(project: string, files: WorkFile[], stopped: () => boolean) {
  const board = files.find((f) => f.name === boardFile)
  const { columns, order } = board ? readBoard(board.text) : { columns: initialColumns, order: [] }
  const rows: Outcome[] = []
  const done = new Set<string>()
  let invalid = false
  let until = performance.now() + slice
  for (const file of files) {
    if (stopped()) return
    if (file === board) continue
    try {
      const row = outcome(project, readTask(file), columns)
      if (row.stage === 'done') done.add(row.name)
      rows.push(row)
    } catch {
      invalid = true
    }
    if (performance.now() >= until) {
      await breath()
      until = performance.now() + slice
    }
  }
  if (stopped()) return
  // A dependency may have appeared later in the folder.
  for (const row of rows) {
    if (!row.blocked) continue
    row.waiting = row.waiting.filter((name) => !done.has(name))
    row.blocked = !!row.waiting.length
  }
  const ranks = new Map(order.map((name, i) => [name, i]))
  rows.sort(
    (a, b) => (ranks.get(a.name) ?? -1) - (ranks.get(b.name) ?? -1) || taskId(b.name) - taskId(a.name),
  )
  return { rows, invalid }
}
