import { type Client, clients } from '@fledgent/contracts'
import { names } from '../lib/clients'
import { Logo } from './Logo'

export function ClientLogo({ c }: { c: Client }) {
  return (
    <>
      <Logo index={clients.indexOf(c)} />
      {names[c]}
    </>
  )
}
