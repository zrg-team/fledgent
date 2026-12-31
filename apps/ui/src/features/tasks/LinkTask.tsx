import { useCallback, useMemo, useState } from 'react'
import { ArrowLeftToLine, ArrowRightFromLine, CornerLeftUp, Link2, ListTree, Plus } from 'lucide-react'
import { Choices } from '../../components/Choices'
import { useI18n } from '../../i18n/I18nProvider'
import { linkConflicts, taskId, taskLinks, type LinkKind, type Task } from './model'
import { TaskPalette } from './TaskPalette'
import type { Work } from './work'

type Props = { w: Work; t: Task; startWithChild?: boolean }

export function LinkTaskButton(props: Props) {
  const { t } = useI18n()
  const [open, show] = useState(false)
  return (
    <>
      <button className="ftText" onClick={() => show(true)}>
        {props.startWithChild ? <Link2 /> : <Plus />}
        {t(props.startWithChild ? 'tasks.linkChildTask' : 'tasks.linkTask')}
      </button>
      {open && <Picker {...props} close={() => show(false)} />}
    </>
  )
}

function Picker({ w, t: task, startWithChild, close }: Props & { close: () => void }) {
  const { t } = useI18n()
  const { tasks } = w
  const [kind, choose] = useState<LinkKind>(startWithChild ? 'child' : 'needs')
  const conflicts = useMemo(
    () => linkConflicts(tasks.items, task.name, kind),
    [tasks.items, task.name, kind],
  )
  const linked = useMemo(
    () => new Set(taskLinks(task, tasks.items).edges.map(({ x }) => x.name)),
    [task, tasks.items],
  )
  const offer = useCallback(
    (x: Task) => {
      if (x.name === task.name) return false
      const already =
        kind === 'child'
          ? x.parent === task.name
          : kind === 'parent'
            ? task.parent === x.name
            : linked.has(x.name)
      if (already) return false
      if (conflicts.has(x.name))
        return t(
          kind === 'parent'
            ? 'tasks.circularChild'
            : kind === 'child'
              ? 'tasks.circularParent'
              : 'tasks.circularDependency',
        )
      const taken = (kind === 'child' && x.parent) || (kind === 'parent' && task.parent)
      return taken ? t('tasks.hasParent') : true
    },
    [kind, task, linked, conflicts, t],
  )

  function connect(x: Task) {
    if (kind === 'child') tasks.put({ ...x, parent: task.name }, true)
    else if (kind === 'parent') tasks.put({ ...task, parent: x.name }, true)
    else if (kind === 'blocks') tasks.put({ ...x, needs: [...x.needs, task.name] })
    else if (kind === 'needs') tasks.put({ ...task, needs: [...task.needs, x.name] })
    else tasks.put({ ...task, related: [...task.related, x.name] })
    close()
  }

  return (
    <TaskPalette
      w={w}
      title={t('tasks.linkTask')}
      about={'#' + taskId(task.name) + ' · ' + task.title}
      offer={offer}
      choose={connect}
      close={close}
    >
      {(restart) => (
        <Choices
          name="wide"
          label={t('tasks.relationship')}
          chosen={kind}
          choose={(value) => {
            choose(value)
            restart()
          }}
          items={[
            { id: 'needs', name: t('tasks.needs'), icon: ArrowLeftToLine },
            { id: 'blocks', name: t('tasks.blocks'), icon: ArrowRightFromLine },
            { id: 'related', name: t('tasks.relatedTo'), icon: Link2 },
            { id: 'child', name: t('tasks.parentOf'), icon: ListTree },
            {
              id: 'parent',
              name: t('tasks.childOf'),
              icon: CornerLeftUp,
              disabled: !!task.parent,
              tip: task.parent ? t('tasks.hasParent') : undefined,
            },
          ]}
        />
      )}
    </TaskPalette>
  )
}
