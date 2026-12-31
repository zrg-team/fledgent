import { useEffect, useMemo, useRef } from 'react'
import { Canvas } from '../../components/canvas/Canvas'
import { useBoard, usePorts } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { statusIcon, statusName } from './Columns'
import { mapTasks } from './mapLayout'
import { Branch, TaskFace, TaskRow } from './MapParts'
import type { Task } from './model'
import type { Work } from './work'

/**
 * All tasks at once. Linked ones have a card each, with lines from a parent or a prerequisite to what
 * follows. The others share a card for each status. Selecting one shows the map of this task.
 */
export function WholeMap({
  w,
  tasks,
  asked,
  focus,
}: {
  w: Work
  tasks: Task[]
  /** What was searched. Its results come into view, wherever somebody has moved the map before. */
  asked: string
  focus: (name: string) => void
}) {
  const { t } = useI18n()
  const board = useBoard('tasks/' + w.id)
  // Filtering makes a new list for each picture. Only other tasks are another map.
  const same = tasks.map((x) => x.name).join()
  const { groups, edges, alone } = useMemo(() => mapTasks(tasks), [w.tasks.items, same])
  const out = useMemo(() => {
    const out = new Map<string, string[]>()
    for (const { from, to, kind } of edges)
      out.set(from, [...(out.get(from) ?? []), kind === 'related' ? to + '~' : to])
    return out
  }, [edges])
  const columns = w.tasks.columns
    .map((column) => ({ column, rows: alone.filter((x) => x.state === column.id) }))
    .filter(({ rows }) => rows.length > 0)
  const port = usePorts(board, '', groups, edges, columns.map(({ column }) => column.id).join())
  const seen = useRef(asked)
  useEffect(() => {
    if (seen.current !== asked) board.home()
    seen.current = asked
  }, [board, asked])
  return (
    <Canvas board={board} name="ftWhole" label={t('tasks.Map')}>
      {groups.map((group) => (
        <div className="ftWholeGroup" key={group[0]![0]!.name}>
          {group.map((row, i) => (
            <div className="ftWholeColumn" key={i}>
              {row.map((x) => (
                <div
                  className="node"
                  key={x.name}
                  data-move={x.name}
                  {...port(x.name, out.get(x.name)?.join(' '))}
                >
                  <TaskFace w={w} task={x} open={() => focus(x.name)} brief />
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
      {columns.length > 0 && (
        <section className="ftWholeRest" aria-label={t('tasks.notLinked')}>
          {columns.map(({ column, rows }) => (
            <div className="node" key={column.id} data-move={'status:' + column.id}>
              <Branch
                icon={statusIcon(column)}
                label={statusName(column, t)}
                count={rows.length}
                first={6}
                row={(i) => (
                  <TaskRow
                    key={rows[i]!.name}
                    w={w}
                    task={rows[i]!}
                    open={() => focus(rows[i]!.name)}
                    owned
                  />
                )}
              />
            </div>
          ))}
        </section>
      )}
    </Canvas>
  )
}
