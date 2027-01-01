import type { TeamDraft, TeamMember } from '@fledgent/contracts'
import { ArrowLeft, PanelRightOpen, Sparkles, SquarePen } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type SetStateAction } from 'react'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import type { QuestionProps } from './Composer'
import { draftContext, editContext, previewOf, type Draft } from './draft'
import { DraftPreview } from './DraftPreview'
import { valid } from './model'
import { pending, threads } from './questionModel'
import { Composer, Questions } from './Questions'
import { keepsOwn } from './MemoryMode'
import { notesFor } from './store'

type Props = Pick<QuestionProps, 'ctx' | 'book' | 'tasks' | 'question' | 'show'> & {
  initialPrompt: string
  quick?: TeamMember
  close: () => void
  save: (member: TeamMember, editing?: TeamDraft['editing']) => Promise<boolean>
  finish: (member: TeamMember, updated: boolean) => void
}

// Keep local edits when visiting the project session or reading another setup conversation.
// A submitted turn carries that snapshot in the project's private chat file.
const edits = new Map<string, Draft>()

export function DraftChat({
  ctx,
  book,
  tasks,
  question,
  initialPrompt,
  quick,
  show,
  close,
  save,
  finish,
}: Props) {
  const { a } = ctx
  const { t, locale } = useI18n()
  const example = useRef<() => void>(() => {})
  const [preview, open] = useState(false)
  const history = useMemo(() => threads(book.questions, true), [book.questions])
  const rounds = question ? history.get(question) : undefined
  // Discard local copies once a turn has been submitted or a chat is forgotten.
  useEffect(() => {
    if (!edits.size || (!book.questions.length && question)) return
    const prefix = a.id + '/'
    const current = new Set([...history.values()].map((turns) => prefix + turns.at(-1)?.id))
    for (const id of edits.keys()) {
      if (id.startsWith(prefix) && !current.has(id)) edits.delete(id)
    }
  }, [a.id, history, question, book.questions.length])
  const last = rounds?.at(-1)
  const editing = last?.editing
  const memberId = editing?.member ?? (question && 'm-' + question.slice(2))
  const member = book.members.find((m) => m.id === memberId)
  // Retire the old preview on save. A follow-up in this same thread starts
  // from the live profile, without replaying notes or a superseded draft.
  const archived = editing ? editing.revision !== book.revision || !member : !!member
  const current = quick ?? (archived ? member : undefined)
  // Setup allows one request at a time. Stop targets that turn, even on a follow-up.
  const running = rounds?.findLast((q) => q.answers.some(pending))?.id
  const key = a.id + '/' + (last?.id ?? '')
  const result = useMemo<{ draft?: Draft; problem?: boolean }>(
    () => (last && !archived ? previewOf(last, a, book.members, locale) : {}),
    [last, archived, a, book.members, locale],
  )
  const [local, setLocal] = useState<{ key: string; draft?: Draft }>()
  const draft = archived
    ? undefined
    : local?.key === key
      ? local.draft
      : (edits.get(key) ?? result.draft)
  const invalid =
    !!draft &&
    !valid(
      draft.member.name,
      book.members.filter((m) => m.id !== editing?.member),
    )
  function change(edit: SetStateAction<Draft | undefined>) {
    const next = typeof edit === 'function' ? edit(edits.get(key) ?? draft) : edit
    if (next) edits.set(key, next)
    setLocal({ key, draft: next })
  }
  const [saving, wait] = useState(false)
  const [remaining, retry] = useState<Draft>()
  const [failed, fail] = useState(false)
  // Notes belong to an existing member ID. Keep the unsaved suffix for retry without
  // creating a second member or submitting a note that was already acknowledged.
  async function commit({ member, notes }: Draft) {
    if (saving) return false
    wait(true)
    fail(false)
    try {
      if (!remaining && !(await save(member, editing))) {
        fail(true)
        return false
      }
      edits.delete(key)
      // One that keeps no notes of its own gets none that nobody would read.
      const own = keepsOwn(member.memory.mode) ? notes : []
      for (const [i, text] of own.entries()) {
        try {
          await notesFor(a.id, member.id, { op: 'add', text })
        } catch {
          retry({ member, notes: own.slice(i) })
          return true
        }
      }
      finish(member, !!editing)
      return true
    } finally {
      wait(false)
    }
  }

  function select(id?: string) {
    open(false)
    fail(false)
    show(id)
  }
  const props: QuestionProps = {
    ctx,
    tasks,
    question,
    show: select,
    setWho: () => {},
    book,
    setup: {
      context: current ? editContext(a, current, book.revision) : draftContext(a, draft, editing),
      needsMember: archived && !member,
      running,
      locked: !!running || invalid || saving,
      example,
      initialPrompt,
    },
  }
  if (remaining)
    return (
      <Modal title={t('team.memory')} close={() => finish(remaining.member, !!editing)} busy={saving}>
        <p role="alert">
          {t(editing ? 'team.updateNotesFailed' : 'team.notesFailed', {
            name: remaining.member.name,
          })}
        </p>
        {remaining.notes.map((note, i) => (
          <p key={i}>{note}</p>
        ))}
        <button className="btn primary" disabled={saving} onClick={() => void commit(remaining)}>
          {t(saving ? 'team.pending' : 'team.retry')}
        </button>
      </Modal>
    )

  const heading = t(current || editing ? 'team.updateWithAI' : 'team.createWithAI')
  return (
    <section className="teamPage teamMain draftChat" aria-label={heading}>
      <header className="setupHeading" inert={saving}>
        <button
          type="button"
          className="iconBtn"
          aria-label={t('team.backToList')}
          data-tip={t('team.backToList')}
          onClick={close}
        >
          <ArrowLeft />
        </button>
        <h2 className="cut">
          <Sparkles />
          {heading}
        </h2>
        {draft && (
          <button
            type="button"
            className="btn soft small draftToggle"
            aria-expanded={preview}
            onClick={() => open(!preview)}
          >
            <PanelRightOpen />
            {t(preview ? 'team.toChat' : 'team.previewDraft')}
          </button>
        )}
        {question && (
          <button
            type="button"
            className="iconBtn setupNew"
            aria-label={t('team.newDraft')}
            data-tip={t('team.newDraft')}
            onClick={() => select()}
          >
            <SquarePen />
          </button>
        )}
      </header>
      <div className={'teamBody' + (preview && draft ? ' panelOpen' : '')}>
        <div className="teamWork" inert={saving}>
          <div className="questionSpace">
            <Questions {...props} />
            <Composer key={quick?.id} {...props} hints={false} />
          </div>
          {result.problem && (
            <p role="alert" className="teamMessage bad">
              {t('team.badDraft')}
            </p>
          )}
        </div>
        {draft && (
          <DraftPreview
            key={question}
            editing={editing && member}
            busy={!!running}
            {...{ ctx, draft, change, saving, failed, commit, invalid }}
            members={book.members}
          />
        )}
      </div>
    </section>
  )
}
