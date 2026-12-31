import { type AgentTerminal, type Client, clients, type ElsewhereSession } from '@fledgent/contracts'
import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { Logo } from '../../components/Logo'
import type { Mood } from './model'

/** The mark of the client, with a small light that shows how its agent is doing. */
export function Mark({ x, mood, fresh, children }: { x: AgentTerminal; mood: Mood; fresh?: boolean; children?:ReactNode }) {
  return (
    <span className="tmMark" data-mood={mood} data-fresh={fresh} aria-hidden="true">
      {children ?? <Logo index={clients.indexOf(x.client)} />}
      <i>{fresh && <Check />}</i>
    </span>
  )
}
/** The same for a session of an earlier day. */
export function StoredMark({ client, runs, children }: { client: Client; runs: boolean; children?:ReactNode }) {
  return (
    <span className="tmMark" data-mood={runs ? 'open' : 'ended'} data-outside aria-hidden="true">
      {children ?? <Logo index={clients.indexOf(client)} />}
      <i />
    </span>
  )
}
/** The same for a session in another window. */
export function OutsideMark({ x }: { x: ElsewhereSession }) {
  return (
    <span
      className="tmMark"
      data-mood={x.state === 'unknown' ? 'open' : x.state}
      data-outside
      aria-hidden="true"
    >
      <Logo index={clients.indexOf(x.client)} />
      <i />
    </span>
  )
}
