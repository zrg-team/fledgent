import { clients, type Memory } from '@fledgent/contracts'
import { Logo } from '../../components/Logo'
import { names } from '../../lib/clients'
import { inOrder } from './model'

/** The agents that know something, each in its color. */
export function KnownBy({ of }: { of: Memory['clients'] }) {
  const known = inOrder(of)
  return (
    <span
      className="memKnown"
      role="img"
      aria-label={known.map((c) => names[c]).join(', ')}
      data-tip={known.map((c) => names[c]).join(', ')}
    >
      {known.map((c) => (
        <i key={c} data-client={c}>
          <Logo index={clients.indexOf(c)} />
        </i>
      ))}
    </span>
  )
}
