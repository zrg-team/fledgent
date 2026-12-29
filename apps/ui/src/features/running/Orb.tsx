import { type Client, clients } from '@fledgent/contracts'
import { Check } from 'lucide-react'
import { Logo } from '../../components/Logo'

/** The mark of a client inside a ring that shows how it is doing. */
export function Orb({ client, state }: { client: Client; state: string }) {
  return (
    <span className="rnOrb" data-state={state} aria-hidden="true">
      <i />
      <i />
      {state === 'ended' ? <Check /> : <Logo index={clients.indexOf(client)} />}
    </span>
  )
}
