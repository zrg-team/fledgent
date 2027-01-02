import { clients, type MessageEnd, type SessionMessage } from '@fledgent/contracts'
import { LoaderCircle, SquareTerminal } from 'lucide-react'
import { useState } from 'react'
import type { AppCtx } from '../../app/context'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { letters, memory } from '../../services/api'
import { openSession } from '../search/open'
import { MemberIcon } from '../team/MemberIcon'
import { useTeam } from '../team/store'
import { nameOf } from '../terminals/model'
import { isSession } from './store'

/** The session as the list has it. One that goes on comes before the one that it has ended as. */
export function sessionOf({ terminals }: AppCtx, end: MessageEnd) {
  const all = terminals.list.filter((x) => isSession(end, { ...x, terminal: x.id, key: x.resume }))
  return all.find((x) => !x.ended) ?? all[0]
}
/** As the list of sessions calls it. */
export function titleOf(ctx: AppCtx, end: MessageEnd) {
  const session = sessionOf(ctx, end)
  return session ? nameOf(session) : (end.title ?? end.member ?? names[end.client])
}
/** Who has written, in words. A session without a title is called like its agent already. */
export const sayOf = (ctx: AppCtx, end: MessageEnd) =>
  [...new Set([end.member, titleOf(ctx, end)])].filter(Boolean).join(' · ')

type Props = { ctx: AppCtx; of: MessageEnd; /** The project. */ agent: string }
/** The picture of an agent of the team. One that has left it has only its name. */
function Face({ ctx, of, agent }: Props) {
  const { members } = useTeam(agent),
    id = sessionOf(ctx, of)?.member
  const member = members.find((m) => (id ? m.id === id : m.name === of.member)),
    icon = ctx.db.agents.find((a) => a.id === agent)?.icon
  return member && <MemberIcon member={member} project={{ icon, id: agent }} size={22} />
}
/** The agent comes first, and then the session that it works in. Without one, the session is enough. */
export function Who({ ctx, of, agent }: Props) {
  const title = titleOf(ctx, of)
  return (
    <>
      {of.member && (
        <span className="msAgent">
          <Face {...{ ctx, of, agent }} />
          <b className="cut">{of.member}</b>
        </span>
      )}
      <Logo index={clients.indexOf(of.client)} />
      {title !== of.member && <span className="cut msTitle">{title}</span>}
    </>
  )
}

/**
 * The name of a session, which leads to it: to the end of its conversation, or to where the message `m`
 * was sent or has arrived. Before it has arrived, it has no place in the session that it is for.
 */
export function SessionLink({ ctx, of, agent, m }: Props & { m?: SessionMessage }) {
  const { t } = useI18n()
  const [asking, ask] = useState(false)
  const session = sessionOf(ctx, of),
    side = m && (of === m.from ? 'from' : m.state === 'delivered' ? 'to' : undefined)
  async function show() {
    if (!side && session) return ctx.openTerminal(session.id)
    ask(true)
    try {
      const { session: kept, hit } = side
        ? await letters.place(m!.id, side)
        : { session: await memory.session(of.client, of.key!), hit: undefined }
      if (kept) openSession({ ctx }, kept, '', hit)
      else if (session) ctx.openTerminal(session.id)
      else return ctx.flash({ say: (t) => t('messages.noSession') })
      if (side && !hit) ctx.flash({ say: (t) => t('messages.noPlace') })
    } catch (e) {
      ctx.fail(e)
    } finally {
      ask(false)
    }
  }
  const inside = <Who {...{ ctx, of, agent }} />,
    about = sayOf(ctx, of) + ' · ' + names[of.client]
  // One that has never begun a conversation has nothing to show once its terminal is gone.
  if (!session && !of.key)
    return (
      <span className="msEnd" title={about}>
        {inside}
      </span>
    )
  return (
    <button
      className="msEnd"
      title={t(side ? `messages.place_${side}` : 'messages.openSession') + '\n' + about}
      aria-busy={asking || undefined}
      disabled={asking}
      onClick={() => void show()}
    >
      {inside}
      <span className="msGo">{asking ? <LoaderCircle className="turning" /> : <SquareTerminal />}</span>
    </button>
  )
}
