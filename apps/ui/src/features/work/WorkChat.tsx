import type { TeamBook, TeamQuestion, WorkItem, WorkVersion } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { CircleAlert, MapPin, MessageSquareText, TriangleAlert, Undo2, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import type { WorkArea } from '../../app/modes'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { isHere } from '../../lib/here'
import { work as works } from '../../services/api'
import { useTeamTasks } from '../tasks/team'
import { Composer, Questions } from '../team/Questions'
import type { Aim, QuestionProps } from '../team/Composer'
import { clientOf, newest, placeText, threadOf, versionOf, type Going } from './model'
import { Recipient } from './Recipient'
import { deskOf, openWork, setLook, setRoute, useDesk } from './store'

type Props = {
  ctx: Ctx
  area: WorkArea
  book: TeamBook
  item: WorkItem
  items: WorkItem[]
  /** The one on the screen. */
  version: WorkVersion
  rounds: TeamQuestion[]
  labelOf: (version: WorkVersion) => string
  refresh: () => Promise<void>
}

/**
 * The chat of the team, about one work. A message goes to one agent and takes the version and the place on
 * the screen along, and what comes of it is linked to that message and not to what is open by then.
 */
export function WorkChat({
  ctx: given,
  area,
  book,
  item,
  items,
  version,
  rounds,
  labelOf,
  refresh,
}: Props) {
  const { t, fmt } = useI18n()
  const { a } = given
  const desk = useDesk(a.id),
    tasks = useTeamTasks(a.id),
    mention = useRef<(m: TeamBook['members'][number]) => void>(() => {})
  const look = desk.looks[item.key] ?? {},
    route = desk.routes[item.key] ?? {},
    draft = desk.drafts[item.key] ?? { text: '' },
    place = look.places?.[version.file]
  const [problem, setProblem] = useState<Text>()
  // What was wrong with a message stands below it. The file can have changed, so it is read again.
  const ctx = useMemo<Ctx>(
    () => ({
      ...given,
      fail(e) {
        setProblem(toText(e))
        void refresh()
      },
    }),
    [given, refresh],
  )
  const sessions = ctx.terminals.list
  function aim(mentioned?: string): Aim {
    const to = mentioned && mentioned !== route.member ? { member: mentioned } : route
    const member = book.members.find((m) => m.id === to.member)
    const client = clientOf(a, book.members, to)
    const thread = threadOf(rounds, member?.id, client)
    const live =
      thread &&
      (thread.answer.state === 'sending' ||
        sessions.some((x) => x.id === thread.answer.session && !x.ended))
    const going: Going = !thread ? 'starts' : live ? 'continues' : 'resumes'
    return {
      name: member?.name ?? t('terminals.mainAgent'),
      ...{ member, client, parent: thread?.root, going: t(`work.${going}`) },
      away: isHere(a, client) ? undefined : t('work.away', { client: names[client] }),
    }
  }
  const show = (file: string, more: { beside?: string } = {}) => {
    const owner = items.find((x) => versionOf(x, file))
    if (owner) openWork(a.id, owner.key, { file, ...more })
  }
  const talk: QuestionProps['work'] = {
    ...{ rounds, aim, draft, kind: area.kind },
    context: { item: item.key, file: version.file, stamp: version.stamp, ...(place && { place }) },
    write(next) {
      setProblem(undefined)
      // Sending writes too, and what was chosen for that message is gone by then.
      setLook(a.id, item, { ...deskOf(a.id).looks[item.key], file: version.file }, next)
    },
    recipient: (aim, mentioned) => (
      <Recipient
        {...{ ctx, route, aim, mentioned }}
        members={book.members}
        choose={(next) => setRoute(a.id, item.key, next)}
      />
    ),
    about: (
      <div className="workAbout">
        <span className="chip" title={version.file}>
          <MessageSquareText />
          {labelOf(version)}
        </span>
        {place && (
          <span className="chip" data-on>
            <MapPin />
            <span className="cut">{placeText(place, t, fmt)}</span>
            <button
              type="button"
              aria-label={t('work.unselect')}
              data-tip={t('work.unselect')}
              onClick={() =>
                setLook(a.id, item, {
                  ...look,
                  file: version.file,
                  places: { ...look.places, [version.file]: undefined },
                })
              }
            >
              <X />
            </button>
          </span>
        )}
      </div>
    ),
    note(round) {
      const { file, place } = round.work!
      const was = versionOf(item, file)
      const text = [was ? labelOf(was) : file.split('/').at(-1), place && placeText(place, t, fmt)]
      return (
        <button
          type="button"
          className="chatFile workNote"
          disabled={!was}
          data-tip={was ? t('work.showPlace') : t('work.gone')}
          onClick={() => openWork(a.id, item.key, { file, places: { ...look.places, [file]: place } })}
        >
          <MapPin />
          <span className="cut">{text.filter(Boolean).join(' · ')}</span>
        </button>
      )
    },
    result(round, answer) {
      const about = round.work!
      if (!answer.made?.length && !answer.changed) return null
      return (
        <div className="workMade">
          {answer.made?.map(({ file }) => {
            const owner = items.find((x) => versionOf(x, file))
            const made = owner && versionOf(owner, file)
            const name = made && owner === item ? labelOf(made) : file.split('/').at(-1)!
            if (!made) return <small key={file}>{t('work.madeGone', { name })}</small>
            return (
              <span className="workVersion" key={file}>
                <button type="button" className="btn small soft" title={file} onClick={() => show(file)}>
                  {t('work.open', { name })}
                </button>
                {owner === item && versionOf(item, about.file) && (
                  <button
                    type="button"
                    className="btn small ghost"
                    onClick={() => show(file, { beside: about.file })}
                  >
                    {t('work.compare')}
                  </button>
                )}
              </span>
            )
          })}
          {answer.changed && (
            <p>
              <TriangleAlert />
              <span>
                {t(about.kept ? 'work.changed' : 'work.changedLost', {
                  file: about.file.split('/').at(-1)!,
                })}
              </span>
              {about.kept && (
                <button
                  type="button"
                  className="btn small ghost"
                  onClick={() =>
                    void works.back(a.id, round.id).then(async (file) => {
                      await refresh()
                      show(file)
                    }, ctx.fail)
                  }
                >
                  <Undo2 />
                  {t('work.back')}
                </button>
              )}
            </p>
          )}
        </div>
      )
    },
    sent(aim) {
      const places = look.places
      setProblem(undefined)
      if (aim.member && aim.member.id !== route.member)
        setRoute(a.id, item.key, { member: aim.member.id })
      setLook(
        a.id,
        item,
        { ...look, file: version.file, places: { ...places, [version.file]: undefined } },
        { text: '' },
      )
      return () => {
        // Whoever has gone on meanwhile keeps what is new.
        const now = deskOf(a.id),
          after = now.looks[item.key] ?? {}
        const empty = !now.drafts[item.key]?.text
        setLook(
          a.id,
          item,
          after.places?.[version.file] || (after.file ?? newest(item).file) !== version.file
            ? after
            : { ...after, file: version.file, places },
          empty ? draft : now.drafts[item.key],
        )
      }
    },
  }
  const props: QuestionProps = {
    ...{ ctx, book, tasks, mention },
    show: () => {},
    setWho: () => {},
    work: talk,
  }
  return (
    <section className="teamPage workChat" aria-label={t('work.chat')}>
      <div className="teamWork">
        <div className="questionSpace">
          <Questions key={item.key} {...props} />
          {!rounds.length && (
            <div className="questionStart" data-empty>
              <h2>{t(`work.ask_${area.kind}`)}</h2>
              <p>{t(`work.askHint_${area.kind}`)}</p>
            </div>
          )}
          {problem && (
            <p className="workProblem" role="alert">
              <CircleAlert />
              <span>{translateText(problem, t)}</span>
            </p>
          )}
          <Composer key={'ask ' + item.key} {...props} hints={false} />
        </div>
      </div>
    </section>
  )
}
