import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { FileProblem } from './FileProblem'
import { HandoffCompose } from './HandoffCompose'
import { HandoffLibrary } from './HandoffLibrary'
import { HandoffNote } from './HandoffNote'
import { HandoffReview } from './HandoffReview'
import { reference, type Handoff, type Run, type Task } from './model'
import { selection } from './selection'
import type { Selection } from './SelectHandoff'
import { useWork, type Dialog, type Work } from './work'

/**
 * Takes one handoff out of the library, or out of a run that gets one now. What it is for is up to
 * the caller. Reading and drafting stay in here, so the search and its place are not lost.
 */
export function ChooseHandoff({
  w,
  title,
  task,
  except,
  isChosen,
  useLabel,
  chosenLabel = useLabel,
  choose,
  dismiss,
}: {
  w: Work
  title: string
  task?: Task
  /** The session that gets the handoff. It has no use for its own. */
  except?: Run
  isChosen: (h: Handoff) => boolean
  useLabel: string
  chosenLabel?: string
  choose: (h: Handoff) => void
  dismiss: () => void
}) {
  const { t } = useI18n()
  const [shown, show] = useState<Dialog>()
  const note = w.notes.get(shown?.note) ?? shown?.preview
  const back = () => show(undefined)
  const labelOf = (h: Handoff) => (isChosen(h) ? chosenLabel : useLabel)
  const status = (
    <>
      <FileProblem files={w.notes} />
      {w.historyError && <small>{t('tasks.earlierSessionsCouldNotBe')}</small>}
    </>
  )
  return (
    <HandoffLibrary
      w={w}
      title={title}
      task={task}
      status={status}
      except={except}
      dismiss={dismiss}
      generate={(run, preview) => show({ id: w.id, view: 'compose', run: reference(run), preview })}
      use={choose}
      useLabel={useLabel}
      row={(h, library) => (
        <HandoffNote
          w={w}
          h={h}
          library={library}
          open={show}
          choose={choose}
          useLabel={labelOf(h)}
          selected={isChosen(h)}
        />
      )}
    >
      {shown?.view === 'compose' && shown.run ? (
        <HandoffCompose
          w={w}
          run={shown.run}
          task={task}
          again={!!note}
          status={status}
          back={back}
          use={choose}
          useLabel={useLabel}
        />
      ) : (
        shown &&
        note && (
          <HandoffReview
            w={w}
            h={note}
            d={shown}
            status={status}
            back={back}
            choose={choose}
            useLabel={labelOf(note)}
          />
        )
      )}
    </HandoffLibrary>
  )
}

/** Selection stays local to the open form, even when it was launched from another handoff. */
export function HandoffPicker({
  ctx,
  task,
  selected,
  choose,
  dismiss,
}: {
  ctx: Ctx
  task?: string
  selected?: string
  choose: (selection: Selection) => void
  dismiss: () => void
}) {
  const w = useWork(ctx, ctx.a.id)
  const { t } = useI18n()
  return (
    <ChooseHandoff
      w={w}
      title={t('tasks.chooseAHandoff')}
      task={w.tasks.get(task)}
      isChosen={(h) => h.name === selected}
      useLabel={t('tasks.useHandoff')}
      choose={(h) => choose(selection(w, h, task))}
      dismiss={dismiss}
    />
  )
}
