import { clients, type MessageEnd } from '@fledgent/contracts'
import type { AppCtx } from '../../app/context'
import { Logo } from '../../components/Logo'
import { names } from '../../lib/clients'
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
export const ClientMark = ({ of }: { of: MessageEnd }) => <Logo index={clients.indexOf(of.client)} />

/** The name of a session, which leads to it. */
export function SessionLink({ ctx, of }: { ctx: AppCtx; of: MessageEnd }) {
  const session = sessionOf(ctx, of),
    name = titleOf(ctx, of)
  const inside = (
    <>
      <ClientMark of={of} />
      <span className="cut">{name}</span>
    </>
  )
  const about = [name, of.member, names[of.client]].filter(Boolean).join(' · ')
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
