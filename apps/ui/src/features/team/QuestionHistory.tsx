import type { TeamMember, TeamQuestion } from '@fledgent/contracts'
import { Activity, Search, Sparkles, SquarePen } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { AgentAvatar } from '../agents/AgentAvatars'
import { Crowd, type QuestionProps } from './Composer'
import { MemberIcon } from './MemberIcon'
import { roleOf, uniform } from './model'
import {
  activeReplies,
  activityGroups,
  answerContent,
  pending,
  plainTitle,
  timeline,
} from './questionModel'

export function QuestionHistory({
  props,
  groups,
  people,
}: {
  props: QuestionProps
  groups: Map<string, TeamQuestion[]>
  people: Map<string, TeamMember>
}) {
  const { ctx, book, question, show } = props
  const { t, fmt } = useI18n()
  const [limit, more] = useState(30)
  const [search, filter] = useState('')
  const query = search.trim().toLowerCase()
  const rows = [...groups].filter(
    ([, history]) =>
      !query ||
      history.some(
        (q) =>
          q.text.toLowerCase().includes(query) ||
          q.answers.some((a) => a.state === 'done' && a.text?.toLowerCase().includes(query)),
      ),
  )
  const open = question && groups.has(question)
  const editing = !question && props.setup?.context.editing
  const target = editing && people.get(editing.member)
  return (
    <>
      <nav
        className="asks"
        aria-label={t('questions.all')}
        data-open={!!open || !!target}
        data-empty={!groups.size}
      >
        {(!!book.members.length || props.setup) && (
          <button
            className="btn newQuestion"
            onClick={() => {
              filter('')
              show()
              document.querySelector<HTMLTextAreaElement>('.teamWork .ask textarea')?.focus()
            }}
          >
            <SquarePen />
            {t(props.setup ? 'team.newDraft' : 'questions.new')}
          </button>
        )}
        {groups.size > 5 || search ? (
          <label className="field">
            <Search />
            <input
              type="search"
              value={search}
              placeholder={t('questions.find')}
              aria-label={t('questions.find')}
              onChange={(e) => filter(e.target.value)}
            />
          </label>
        ) : (
          <h2>{t(props.setup ? 'team.recentDrafts' : 'questions.recent')}</h2>
        )}
        <div className="askList">
          {!rows.length && <p>{t(query ? 'questions.noMatches' : 'questions.empty')}</p>}
          {rows.slice(0, limit).map(([id, history]) => {
            const latest = timeline(history).findLast(
              (line) => !line.answer || line.answer.state === 'done',
            )!
            const status = id === question ? undefined : activityGroups(activeReplies(history))[0]
            const preview = latest.answer && plainTitle(answerContent(latest.answer))
            const members = [
              ...new Set(history.flatMap((q) => q.answers.map((a) => a.member))),
            ].flatMap((id) => people.get(id) ?? [])
            const done = history.reduce(
              (n, q) => n + q.answers.filter((a) => a.state === 'done').length,
              0,
            )
            return (
              <button
                key={id}
                className="askRow"
                aria-current={id === question ? 'page' : undefined}
                onClick={() => show(id)}
              >
                <b>{history[0].text}</b>
                {status ? (
                  <small className="cut activePreview">
                    {t(status.key, {
                      name: status.answers.map((a) => a.name).join(', '),
                      count: status.answers.length,
                    })}
                    {status.dots && '…'}
                  </small>
                ) : (
                  preview && (
                    <small className="cut">
                      {latest.answer?.name} · {preview}
                    </small>
                  )
                )}
                <span>
                  {history.some((q) => q.answers.some(pending)) && <Activity />}
                  {props.setup ? (
                    <AgentAvatar id={ctx.a.id} />
                  ) : (
                    <Crowd members={members} project={ctx.a} limit={3} />
                  )}
                  {t('questions.replyCount', { count: done })}
                  <time title={fmt.time(latest.at)}>{fmt.moment(latest.at)}</time>
                </span>
              </button>
            )
          })}
          {rows.length > limit && (
            <button className="btn" onClick={() => more(limit + 30)}>
              {t('common.showMore')}
            </button>
          )}
        </div>
      </nav>
      {target ? (
        <div className="questionStart">
          <div className="askTeam" aria-hidden="true">
            <MemberIcon project={ctx.a} member={target} size={76} />
          </div>
          <h1>{t('team.editing', { name: target.name })}</h1>
          <p>{t('team.refine')}</p>
        </div>
      ) : (
        !open && (
          <div className="questionStart" data-empty={!groups.size}>
            <div className="askTeam" aria-hidden="true">
              {props.setup &&
                ['builder', 'reviewer', 'tester'].map((id) => (
                  <MemberIcon
                    key={id}
                    project={ctx.a}
                    member={{ look: uniform(roleOf(id)!) }}
                    size={76}
                  />
                ))}
              {!props.setup &&
                book.members
                  .slice(0, 5)
                  .map((m) => <MemberIcon key={m.id} project={ctx.a} member={m} size={76} />)}
            </div>
            <h1>
              {t(
                props.setup
                  ? 'team.describe'
                  : book.members.length
                    ? 'questions.welcome'
                    : 'questions.all',
              )}
            </h1>
            <p>
              {t(
                props.setup
                  ? 'team.draftHint'
                  : book.members.length
                    ? 'questions.welcomeHint'
                    : 'team.noTeam',
              )}
            </p>
            {props.setup && (
              <button
                type="button"
                className="draftExample"
                onClick={() => props.setup?.example.current()}
              >
                <Sparkles />
                {t('team.draftExample')}
              </button>
            )}
          </div>
        )
      )}
    </>
  )
}
