import { type Text, toText } from '@fledgent/i18n'
import { useState } from 'react'
import { Confirm } from '../../components/Confirm'
import { useI18n } from '../../i18n/I18nProvider'
import { FileProblem } from './FileProblem'
import { noteWithout, type Task } from './model'
import { taskPath } from './store'
import { working, type Work } from './work'

/** The file goes to the trash. Nothing else is deleted, it only lets go of this task. */
export function DeleteTask({
  w,
  task,
  done,
  close,
}: {
  w: Work
  task: Task
  done: () => void
  close: () => void
}) {
  const { t } = useI18n()
  const { tasks, notes } = w
  const [problem, fail] = useState<Text>()
  const open = working(w, task).length
  async function remove() {
    const path = taskPath(tasks, task)
    try {
      await tasks.remove(task.name)
    } catch (e) {
      const why = toText(e)
      const changed = typeof why === 'object' && why.code === 'fileChanged'
      // What could not be saved has its own message with a way out.
      fail(tasks.error ? undefined : changed ? t('tasks.deleteChanged') : why)
      void tasks.load()
      return false
    }
    notes.putMany(noteWithout(notes.items, path))
    done()
    return true
  }
  return (
    <Confirm
      title={t('tasks.deleteTitle', { title: task.title })}
      action={t('tasks.deleteTask')}
      problem={problem}
      run={remove}
      close={close}
    >
      <FileProblem files={tasks} />
      <p>
        {t('tasks.deleteMoves')} <code>{task.name}</code>
      </p>
      <p>
        {t('tasks.deleteKeeps')} {open > 0 && t('tasks.deleteOpen', { count: open })}
      </p>
    </Confirm>
  )
}
