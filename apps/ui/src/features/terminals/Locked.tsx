import { clientFacts, type Client } from '@fledgent/contracts'
import type { ReactNode } from 'react'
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
  const cell = useCell(),
    { signs, box, style } = clientFacts[client].look
  return (
    <footer className="tmLocked" data-client={client}>
      <div className="tkField" style={{ ...cell.style, ...style }} data-box={box}>
        <span aria-hidden="true">{signs.ask}</span>
        <span className="cut">{hint}</span>
      </div>
      <div className="tkBelow">{children}</div>
    </footer>
  )
}
