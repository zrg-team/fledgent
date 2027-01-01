import { type Client, clients } from '@fledgent/contracts'
import { names } from '../lib/clients'
import { Logo } from './Logo'

/** Its logo and its name. `bare` is for a place where something else says the name. */
export function ClientLogo({ c, bare }: { c: Client; bare?: boolean }) {
  return (
    <>
      <Logo index={clients.indexOf(c)} />
      {!bare && names[c]}
    </>
  )
}
