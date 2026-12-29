import type { Client } from '@fledgent/contracts'

/** A share from 0 to 1. The number beside it is always written out. */
export function Meter({ value, client }: { value: number; client?: Client }) {
  return (
    <span className="meter" data-client={client} aria-hidden="true">
      <i style={{ width: value * 100 + '%' }} />
    </span>
  )
}
