import { clients, type MessageEnd } from '@fledgent/contracts'
import type { AppCtx } from '../../app/context'
import { Logo } from '../../components/Logo'
import { names } from '../../lib/clients'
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

/** The name of a session, which leads to it. */
export function SessionLink({ ctx, of, agent }: Props) {
  const session = sessionOf(ctx, of),
    inside = <Who {...{ ctx, of, agent }} />
  const about = sayOf(ctx, of) + ' · ' + names[of.client]
  return session ? (
    <button className="msEnd" title={about} onClick={() => ctx.openTerminal(session.id)}>
      {inside}
    </button>
  ) : (
    <span className="msEnd" title={about}>
      {inside}
    </span>
  )
}
