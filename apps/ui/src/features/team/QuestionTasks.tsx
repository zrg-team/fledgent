import type { TeamAnswer, TeamQuestion } from '@fledgent/contracts'
import { Check, ListPlus, X } from 'lucide-react'
import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import { taskId } from '../tasks/model'
import type { QuestionProps } from './Composer'
import { answerText, mentions, plainTitle, suggestions } from './questionModel'

type Props = Pick<QuestionProps, 'tasks' | 'ctx' | 'book'> & {
  round: TeamQuestion
  answer: TeamAnswer
}

/** Review the text before putting it in a potentially shared task file. Never copy the profile or the full session. */
export function QuestionTasks({ tasks, ctx, book, round, answer }: Props) {
  const { t } = useI18n()
  const [drafts, edit] = useState<{ title: string; member: string }[]>()
  const [made, created] = useState<string[]>([])
  const summary = round.mode === 'summary'
  const proposals = summary ? suggestions(answer.text ?? '') : []
  const prepare = () => {
    const { heading, body } = answerText(answer)
    const titles = proposals.length
      ? proposals
      : [heading || plainTitle(body.split('\n')[0]) || plainTitle(round.text)]
    const author = book.members.find((m) => m.id === answer.member)
    edit(
      titles.map((title) => ({
        title,
        member: mentions(title, book.members)[0] ?? author?.id ?? '',
      })),
    )
  }
  const label =
    proposals.length > 1 ? t('questions.makeMany', { count: proposals.length }) : t('questions.make')
  if (made.length)
    return (
      <button
        className="btn ghost small good"
        onClick={() => ctx.openTasks(ctx.a.id, 'details/' + made[0])}
      >
        <Check />
        {made.length === 1 ? '#' + taskId(made[0]) : t('questions.made', { count: made.length })}
      </button>
    )
  return (
    <>
      <button
        className={summary ? 'btn primary' : 'btn ghost small'}
        onClick={prepare}
        disabled={!tasks.ready}
        title={tasks.off ? t('questions.taskOff') : undefined}
      >
        <ListPlus />
        {label}
      </button>
      {drafts && (
        <Modal title={t('questions.review')} close={() => edit(undefined)}>
          <p>{t('questions.draft')}</p>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              if (!tasks.ready || drafts.some((d) => !d.title.trim())) return
              const files = drafts.flatMap((d) => {
                const owner = book.members.find((m) => m.id === d.member)
                const task = tasks.create(d.title, owner?.name)
                return task ? [task.name] : []
              })
              created(files)
              edit(undefined)
            }}
          >
            {drafts.map((d, i) => (
              <div className="questionDraft" key={i}>
                <label className="grow">
                  {t('tasks.taskTitle')}
                  <input
                    required
                    maxLength={150}
                    value={d.title}
                    onChange={(e) => edit(drafts.with(i, { ...d, title: e.target.value }))}
                  />
                </label>
                <label>
                  {t('tasks.assignees')}
                  <select
                    value={d.member}
                    onChange={(e) => edit(drafts.with(i, { ...d, member: e.target.value }))}
                  >
                    <option value="">{t('tasks.unassigned')}</option>
                    {book.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                {drafts.length > 1 && (
                  <button
                    type="button"
                    className="iconBtn small"
                    aria-label={t('common.remove') + ' ' + d.title}
                    data-tip={t('common.remove')}
                    onClick={() => edit(drafts.filter((_, index) => index !== i))}
                  >
                    <X />
                  </button>
                )}
              </div>
            ))}
            <div className="formEnd">
              <button type="button" className="btn ghost" onClick={() => edit(undefined)}>
                {t('common.cancel')}
              </button>
              <button
                className="btn primary"
                disabled={!tasks.ready || drafts.some((d) => !d.title.trim())}
              >
                <ListPlus />
                {t('questions.create', { count: drafts.length })}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
