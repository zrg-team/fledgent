import { type Client, clients } from '@fledgent/contracts'
import { Check } from 'lucide-react'
import { Logo } from '../../components/Logo'
import { sign } from '../../lib/sign'
import { MemberIcon } from '../team/MemberIcon'
import type { Session } from './model'

/**
 * The mark of a client inside a ring that shows how it is doing. The ring is the only part that moves,
 * and it lies above all others: with sixty sessions each further part would cost the map a layer.
 */
export function Orb({ client, state, session }: { client: Client; state: string; session?: Session }) {
  return (
    <span className="rnOrb" data-state={state} aria-hidden="true" ref={sign}>
      {state === 'ended' ? (
        <Check />
      ) : session?.member ? (
        <MemberIcon
          member={session.member}
          project={{ icon: session.projectIcon, id: session.projectId }}
          size={24}
        />
      ) : (
        <Logo index={clients.indexOf(client)} />
      )}
      <i />
    </span>
  )
}
