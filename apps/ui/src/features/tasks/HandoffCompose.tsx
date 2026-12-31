import { Check, Forward } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Modal } from '../../components/Modal'
import { localizeSample } from '../../demo/localize'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { demo } from '../../services/api'
import { draft, reference, stable, summary, type Handoff, type Run, type Task } from './model'
import { taskPath } from './store'
import { close, transcript, type Work } from './work'

/** Drafts the handoff of one run. A session has one file, so an earlier one gets the new text. */
export function HandoffCompose({
  w,
  run,
  task,
  again,
  status,
  back = close,
  saved,
  use,
  useLabel,
}: {
  w: Work
  run: Run
  task?: Task
  /** The session has a handoff already, saved or not. */
  again?: boolean
  status: ReactNode
  back?: () => void
  /** Keeps it for later. A form that waits for a handoff has no use for that. */
  saved?: (h: Handoff) => void
  /** Goes on with it at once. */
  use: (h: Handoff) => void
  useLabel: string
}) {
  const { t } = useI18n()
  const { notes, tasks, location } = w
  const name = stable(run)
  const current = notes.get(name)
  const [body, edit] = useState(''),
    [sequence, seq] = useState(0),
    [loading, wait] = useState(true),
    [problem, fail] = useState('')
  const [opened] = useState(current?.saved)
  useEffect(() => {
    let live = true
    void transcript(run, 0, () => !live)
      .then(
        (rows) => {
          if (!live) return
          seq(summary(rows)?.sequence ?? 0)
          edit(draft(demo ? localizeSample(rows, t) : rows) || current?.body || '')
          if (!rows.length) fail(t('tasks.noReadableConversationWriteA'))
        },
        () => {
          if (!live) return
          edit(current?.body || '')
          fail(t('tasks.noReadableConversationWriteA'))
        },
      )
      .finally(() => {
        if (live) wait(false)
      })
    return () => {
      live = false
    }
  }, [])
  const ready = notes.loaded && location && (location.mode === 'off' || tasks.loaded)
  const blocked = !ready || !body.trim() || loading
  function save(then: (h: Handoff) => void) {
    // A compact that arrived meanwhile has replaced the text this draft was meant for.
    if (current?.saved !== opened) return fail(t('tasks.summaryChanged'))
    const path = task && taskPath(tasks, task)
    const h: Handoff = {
      ...current,
      name,
      body: body.trim(),
      sequence: Math.max(sequence, current?.sequence ?? 0),
      run: reference(run),
      tasks: [...new Set([...(current?.tasks ?? []), ...(path ? [path] : [])])],
      saved: Date.now(),
      linked: current?.linked ?? [],
      used: current?.used ?? [],
    }
    notes.put(h, true)
    then(h)
  }
  return (
    <Modal
      title={t(again || current ? 'tasks.regenerateHandoff' : 'tasks.generateHandoff')}
      close={back}
      name="ftModal"
      instead
    >
      {status}
      {problem && <p role="alert">{problem}</p>}
      <b>{run.title}</b>
      <small>
        {names[run.client]} · {name}
      </small>
      <p>{t('tasks.checkTheSummaryForPrivate')}</p>
      <textarea
        aria-label={t('tasks.handoffSummary')}
        rows={12}
        value={body}
        onChange={(e) => edit(e.target.value)}
        disabled={loading}
        placeholder={t(loading ? 'tasks.readingConversation' : 'tasks.whatShouldTheNextSession')}
      />
      <div className="formEnd">
        <button className="btn ghost" onClick={back}>
          {t('tasks.cancel')}
        </button>
        {saved && (
          <button className="btn" disabled={blocked} onClick={() => save(saved)}>
            <Check />
            {t('tasks.saveHandoff')}
          </button>
        )}
        <button className="btn primary" disabled={blocked} onClick={() => save(use)}>
          <Forward />
          {useLabel}
        </button>
      </div>
    </Modal>
  )
}
