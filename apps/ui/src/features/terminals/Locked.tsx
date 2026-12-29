import type { Client } from '@fledgent/contracts'
import type { ReactNode } from 'react'
import { signs } from './look'
import { useCell } from './room'

/**
 * Where the client has the field for a message. Nobody can write here until the session goes on
 * in the app, and `children` has the button for that.
 */
export function Locked({
  client,
  hint,
  children,
}: {
  client: Client
  hint: string
  children: ReactNode
}) {
  const cell = useCell()
  return (
    <footer className="tmLocked" data-client={client}>
      <div className="tkField" style={cell.style}>
        <span aria-hidden="true">{signs[client].ask}</span>
        <span className="cut">{hint}</span>
      </div>
      <div className="tkBelow">{children}</div>
    </footer>
  )
}
