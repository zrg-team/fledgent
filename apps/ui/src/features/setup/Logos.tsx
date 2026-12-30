import { clients as every, type Client } from '@fledgent/contracts'
import { Logo } from '../../components/Logo'
import { names } from '../../lib/clients'

/** Who it is about. */
export function Logos({ of, label }: { of: readonly Client[]; label?: string }) {
  const who = of.map((c) => names[c]).join(', ')
  return (
    <span className="obLogos" role="img" aria-label={label ?? who} data-tip={label ?? who}>
      {of.map((c) => (
        <Logo key={c} index={every.indexOf(c)} />
      ))}
    </span>
  )
}
