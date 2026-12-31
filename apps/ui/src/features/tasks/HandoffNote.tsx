import { ArrowUpRight, Check, ChevronRight, Forward, Link2Off } from 'lucide-react'
import { clients } from '@fledgent/contracts'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import type { LibraryRow } from './HandoffLibrary'
import { belongsToTask, handoffExcerpt, taskId, toggleTask, type Handoff, type Task } from './model'
import { taskPath } from './store'
import { close, dialog, openSource, resolve, type Dialog, type Work } from './work'

export const toggle = (items: string[], value: string) =>
  items.includes(value) ? items.filter((x) => x !== value) : [...items, value]
export const taskTitle = (t: Task) => '#' + taskId(t.name) + ' · ' + t.title

/** One handoff in a list. Its button hands the work on, or takes the note into the open form. */
export function HandoffNote({
  w,
  h,
  task,
  library,
  open = dialog,
  choose,
  useLabel,
  selected,
}: {
  w: Work
  h: Handoff
  task?: Task
  library?: LibraryRow
  /** Shows the whole text. */
  open?: (choice: Dialog) => void
  choose?: (h: Handoff) => void
  useLabel?: string
  selected?: boolean
}) {
  const { t: tr, fmt } = useI18n()
  const { id, ctx, sources, notes, tasks } = w
  const source = resolve(sources, h.run)
  const preview = notes.get(h.name) ? undefined : h
  const choice = { id, note: h.name, task: task?.name, preview }
  const read = (raw = false) => open({ ...choice, view: 'read', raw })
  const path = task && taskPath(tasks, task)
  const included = task && path && belongsToTask(h, task, path)
  return (
    <article className="ftNote">
      {library && (
        <div className="ftLibraryIcon">
          <Logo index={clients.indexOf(h.run.client)} />
        </div>
      )}
      <div className="ftNoteTop">
        <button
          className="ftName"
          disabled={!source && !library}
          title={
            library
              ? source?.title || h.run.title
              : source
                ? tr('tasks.openSourceSession')
                : tr('tasks.sourceSessionUnavailable')
          }
          onClick={() => (source && !choose ? openSource(ctx, source) : read())}
        >
          <span>{source?.title || h.run.title}</span> {source && !choose && <ArrowUpRight />}
        </button>
        {choose ? (
          <button className="btn small ftLaunch" aria-pressed={selected} onClick={() => choose(h)}>
            {selected && <Check />} {useLabel}
          </button>
        ) : (
          <button className="btn small ftLaunch" onClick={() => dialog({ ...choice, view: 'launch' })}>
            <Forward />
            {tr('tasks.handOff')}
          </button>
        )}
      </div>
      <button
        className="ftNoteFile"
        title={preview ? tr('tasks.latestCompact') : notes.path + '/' + h.name}
        onClick={() => read(!preview)}
      >
        {names[h.run.client]} ·{' '}
        {preview ? (
          tr('tasks.latestCompact')
        ) : library ? (
          tr('tasks.savedHandoff')
        ) : (
          <code>
            {h.run.client}-{h.run.key?.slice(0, 8)}….md
          </code>
        )}{' '}
        · {library ? fmt.time(h.saved) : fmt.clock(h.saved)}
      </button>
      <button className="ftExcerpt" onClick={() => read()}>
        <span>{library?.excerpt ?? handoffExcerpt(h.body)}</span>
        <ChevronRight />
      </button>
      {library && (library.links.length > 0 || task) && (
        <div className="ftLibraryLinks">
          {library.links.map((x) =>
            choose ? (
              <small className="cut" key={x.name}>
                {taskTitle(x)}
              </small>
            ) : (
              <button
                key={x.name}
                className="ftText"
                onClick={() => {
                  close()
                  ctx.openTasks(id, 'details/' + x.name)
                }}
              >
                <span className="cut">{taskTitle(x)}</span> <ArrowUpRight />
              </button>
            ),
          )}
          {task && path && (
            <button
              className="ftText ftRemove"
              onClick={() => notes.put(toggleTask(h, task, path), true)}
            >
              {included ? tr('tasks.removeFromTask') : tr('tasks.addToTask')}
            </button>
          )}
        </div>
      )}
      {!library && included && (
        <button className="ftText ftRemove" onClick={() => notes.put(toggleTask(h, task, path), true)}>
          <Link2Off /> {tr('tasks.removeFromTask')}
        </button>
      )}
    </article>
  )
}
