import { type Client, clients } from '@fledgent/contracts'
import { Check } from 'lucide-react'
import { Logo } from '../../components/Logo'
import { sign } from '../../lib/sign'

/**
 * The mark of a client inside a ring that shows how it is doing. The ring is the only part that moves,
 * and it lies above all others: with sixty sessions each further part would cost the map a layer.
 */
export function Orb({ client, state }: { client: Client; state: string }) {
  return (
    <span className="rnOrb" data-state={state} aria-hidden="true" ref={sign}>
      {state === 'ended' ? <Check /> : <Logo index={clients.indexOf(client)} />}
      <i />
    </span>
  )
}
