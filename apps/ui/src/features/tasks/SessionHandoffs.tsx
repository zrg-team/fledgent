import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link2, Plus } from 'lucide-react'
import { clients } from '@fledgent/contracts'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { ChooseHandoff } from './ChooseHandoff'
import { useSessionNotes } from './compacts'
import { HandoffReview } from './HandoffReview'
import { Linked } from './Linked'
import { TaskSetup } from './TaskSetup'
import { ref, reference, resolve, sameSession, stable, type Run, type Task } from './model'
import { TaskPalette } from './TaskPalette'
import { TaskRow } from './TaskRow'
import { active, close, type Work } from './work'

/**
 * The handoff of one session, open to read at once. There is never a second dialog: a list to choose
 * from takes its place and leads back to it.
 */
export function SessionHandoffs({ w, run, status }: { w: Work; run: Run; status: ReactNode }) {
  const { t } = useI18n()
  const { ctx, id, notes, tasks, sources, location } = w
  const { items, loading } = useSessionNotes(w, run)
  const [step, go] = useState<'add' | 'back' | 'link'>()
  const [tab, show] = useState('')
  const linker = useRef<HTMLButtonElement>(null)
  const own = stable(run)
  // A session that was resumed has a run for each of its terminals.
  const runs = useMemo(
    () => new Set([run, ...sources.filter((s) => sameSession(s, run))].map(ref)),
    [sources, run.client, run.id, run.key],
  )
  const here = (refs: string[]) => refs.some((r) => runs.has(r))
  const given = items.filter((h) => h.name !== own && (here(h.linked) || here(h.used)))
  const other = given.find((h) => h.name === tab)
  const h = other ?? items.find((h) => h.name === own)
  const isLinked = useCallback(
    (task: Task) => task.runs.some((r) => sameSession(r, run)),
    [run.client, run.id, run.key],
  )
  const offer = useCallback((task: Task) => !isLinked(task), [isLinked])
  const linked = tasks.items.filter(isLinked)
  const done = () => go(undefined)
  if (step === 'add')
    return (
      <ChooseHandoff
        w={w}
        title={t('tasks.addHandoffToRun')}
        except={run}
        isChosen={(h) => here(h.linked)}
        useLabel={t('tasks.addToRun')}
        chosenLabel={t('tasks.addedToRun')}
        choose={(h) => {
          const newest = notes.get(h.name) ?? h
          if (!here(newest.linked)) notes.put({ ...newest, linked: [...newest.linked, ref(run)] }, true)
          show(h.name)
          go('back')
        }}
        dismiss={() => go('back')}
      />
    )
  if (step === 'link' && location?.mode === 'off')
    return <TaskSetup id={id} close={done} done={() => go('link')} />
  return (
    <>
      <HandoffReview
        w={w}
        h={h}
        d={{
          id,
          view: 'read',
          note: h?.name,
          preview: h && !notes.get(h.name) ? h : undefined,
        }}
        status={status}
        loading={loading}
        from={other ? undefined : run}
        tabs={
          given.length > 0 && (
            <>
              <button aria-pressed={!other} onClick={() => show('')}>
                {t('tasks.thisSession')}
              </button>
              {given.map((h) => {
                const title = resolve(sources, h.run)?.title || h.run.title
                return (
                  <button
                    key={h.name}
                    aria-pressed={h === other}
                    title={title}
                    onClick={() => show(h.name)}
                  >
                    <Logo index={clients.indexOf(h.run.client)} />
                    <span className="cut">{title}</span>
                  </button>
                )
              })}
            </>
          )
        }
        links={
          !other &&
          linked.length > 0 &&
          linked.map((task) => (
            <Linked
              key={task.name}
              label={t('tasks.removeLink')}
              unlink={() =>
                tasks.put({ ...task, runs: task.runs.filter((r) => !sameSession(r, run)) }, true)
              }
            >
              <TaskRow
                w={w}
                task={task}
                open={() => {
                  close()
                  ctx.openTasks(id, 'details/' + task.name)
                }}
              />
            </Linked>
          ))
        }
        hint={
          other && !here(other.used) && active(resolve(sources, run))
            ? t('tasks.pasteIntoSession')
            : undefined
        }
        remove={
          other && here(other.linked)
            ? () => notes.put({ ...other, linked: other.linked.filter((r) => !runs.has(r)) }, true)
            : undefined
        }
        acts={
          <>
            <button
              className="btn"
              autoFocus={step === 'back'}
              disabled={!notes.loaded}
              onClick={() => go('add')}
            >
              <Plus /> {t('tasks.addHandoffToRun')}
            </button>
            {!other && (
              <button
                ref={linker}
                className="btn"
                aria-haspopup="dialog"
                aria-expanded={step === 'link'}
                disabled={!location}
                onClick={() => go(step === 'link' ? undefined : 'link')}
              >
                <Link2 /> {t('tasks.linkToTask')}
              </button>
            )}
          </>
        }
      />
      {step === 'link' && (
        <TaskPalette
          w={w}
          at={linker}
          title={t('tasks.linkToTask')}
          offer={offer}
          activeFirst
          choose={(task) => {
            tasks.put({ ...task, runs: [reference(run), ...task.runs] }, true)
            done()
          }}
          create={() => {
            close()
            ctx.openTasks(id, '')
          }}
          close={done}
        />
      )}
    </>
  )
}
