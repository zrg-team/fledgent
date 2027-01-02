import { mainAgent, type TeamQuestion, type WorkItem } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { MessagesSquare, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import type { ModePage } from '../../app/modes'
import { Choices } from '../../components/Choices'
import { Fact, PageBar } from '../../components/PageBar'
import { Notice } from '../../components/Notice'
import { ToolButton } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { useNarrow } from '../../lib/useNarrow'
import { useTeam } from '../team/store'
import { pending } from '../team/questionModel'
import { moodOf } from '../terminals/model'
import { AllWork } from './AllWork'
import { newest, roundsOf, titleOf, versionOf } from './model'
import { OneWork } from './OneWork'
import { openWork, setDesk, useDesk } from './store'
import { useWork } from './useWork'
import { WorkChat } from './WorkChat'

/** A page that is not wider than this shows the work or the chat, and not both. */
const wide = 900
/** And here only the icons of the two have room. */
const small = 420

/** The one work area of all types of projects: one work with its versions and a chat beside it, or all. */
export function Work({ ctx, page, mode }: ModePage) {
  const { t } = useI18n()
  const { a } = ctx,
    area = mode.work!,
    one = page === area.one
  const desk = useDesk(a.id),
    book = useTeam(a.id, true)
  const root = useRef<HTMLDivElement>(null),
    narrow = useNarrow(root, wide),
    tiny = useNarrow(root, small)
  const asked = book.questions.some((q) => q.work && q.answers.some(pending))
  const busy =
    asked || ctx.terminals.list.some((x) => x.agent === a.id && !x.ended && moodOf(x) === 'working')
  const { list, problem, refresh, put } = useWork(a.id, area.kind, busy)
  // An answer that names a new version is there before the list has it.
  const made = book.questions.flatMap((q) => q.answers.flatMap((x) => x.made?.map((y) => y.file) ?? []))
  const news = made.join()
  useEffect(() => void (news && refresh()), [news, refresh])
  const questions = useMemo(
    () =>
      book.questions.map((round): TeamQuestion => {
        if (round.answers[0]?.member !== mainAgent) return round
        const name = t('terminals.mainAgent')
        return { ...round, answers: round.answers.map((x) => ({ ...x, name })) }
      }),
    [book.questions, t],
  )
  const items = list?.items ?? []
  const item = items.find((x) => x.key === desk.item) ?? items[0]
  const rounds = useMemo(() => (item ? roundsOf(questions, item.key) : []), [questions, item?.key])

  if (!item)
    return (
      <div className="workPage" ref={root}>
        {list ? (
          <div className="blank">
            <mode.icon />
            <b>{t(`work.empty_${area.kind}`)}</b>
            <p>{t(`work.emptyHint_${area.kind}`)}</p>
            <span className="flex">
              <button className="btn" onClick={() => ctx.go('files')}>
                {t('app.page_files')}
              </button>
              <button className="btn primary" onClick={() => ctx.run(a.id)}>
                <Plus />
                {t(`work.new_${area.kind}`)}
              </button>
            </span>
          </div>
        ) : (
          <div className="pvEmpty">
            {problem ? (
              <Notice kind="warn">{translateText(problem, t)}</Notice>
            ) : (
              <p role="status">{t('preview.looking')}</p>
            )}
          </div>
        )}
      </div>
    )
  const look = desk.looks[item.key] ?? {}
  const version = versionOf(item, look.file) ?? newest(item)
  const labelOf = (x: { n: number; file: string }, of: WorkItem = item) =>
    of.versions.filter((v) => v.n === x.n).length > 1 ? x.file.split('/').at(-1)! : 'v' + x.n
  const open = (key: string) => openWork(a.id, key)
  const called = (name: string) => (tiny ? { tip: name } : { name })
  const chat = one && (narrow ? desk.front === 'chat' : desk.chat)
  const waits = rounds.some((round) => round.answers.some((x) => x.waiting))
  return (
    <div className="workPage" ref={root} data-chat={chat || undefined} data-narrow={narrow || undefined}>
      <PageBar
        lead={
          one && (
            <select
              className="workPick"
              aria-label={t(`work.pick_${area.kind}`)}
              value={item.key}
              onChange={(e) => open(e.target.value)}
            >
              {items.map((x) => (
                <option key={x.key} value={x.key}>
                  {titleOf(x, items)}
                </option>
              ))}
            </select>
          )
        }
        facts={
          !one && (
            <Fact>{t(`work.count_${area.kind}`, { count: items.length + (list?.more ?? 0) })}</Fact>
          )
        }
      >
        <ToolButton icon={Plus} name={t(`work.new_${area.kind}`)} onClick={() => ctx.run(a.id)} />
        {one &&
          (narrow ? (
            <Choices
              label={t('work.front')}
              items={[
                { id: 'work' as const, ...called(t(`app.page_${area.one}`)), icon: mode.icon },
                {
                  ...{ id: 'chat' as const, ...called(t('work.chat')), icon: MessagesSquare },
                  ...(waits && { count: '!', asks: true }),
                },
              ]}
              chosen={desk.front}
              choose={(front) => setDesk(a.id, { front })}
            />
          ) : (
            <ToolButton
              icon={MessagesSquare}
              name={t('work.chat')}
              on={desk.chat}
              onClick={() => setDesk(a.id, { chat: !desk.chat })}
            />
          ))}
      </PageBar>
      {problem && (
        <div className="workStale">
          <Notice kind="warn">{translateText(problem, t)}</Notice>
        </div>
      )}
      {one ? (
        <div className="workBody">
          {!(narrow && chat) && (
            <OneWork
              {...{ ctx, area, item, version, look, rounds, labelOf, put, refresh }}
              items={items}
            />
          )}
          {chat && <WorkChat {...{ ctx, area, book, item, items, version, rounds, labelOf, refresh }} />}
        </div>
      ) : (
        <AllWork {...{ ctx, area, items, labelOf }} more={list?.more ?? 0} questions={questions} />
      )}
    </div>
  )
}
