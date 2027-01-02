import type { Usage, View } from '@fledgent/contracts'
import { useState } from 'react'
import { clientsHere } from '../../lib/here'
import { useEvery } from '../../lib/useEvery'
import { usage } from '../../services/api'

/** How soon the clients are asked again while the page stays open. */
const pace = 30 * 60000
/** The question that is open now. Who leaves the page and comes back waits for the same answer. */
let open: Promise<Usage> | undefined

/**
 * Asks for the limits of the plans as soon as somebody looks at them. Not every client writes them
 * down while it works, so without a question they can be days old. Says whether one is open.
 *
 * Who opens the page again and again does not start the clients each time: engines/meter leaves
 * each of them alone for some minutes, see `PAUSE` in `plans.rs`. Only Update asks sooner.
 */
export function useLimits(show: (data: Usage) => void, project?: View) {
  const [asking, set] = useState(false)
  // A newly installed client can report its plan without waiting for the next half-hour check.
  const available = project ? clientsHere(project).join() : 'limits'
  useEvery(pace, available, async (current) => {
    set(true)
    try {
      open ??= usage(true).finally(() => (open = undefined))
      const data = await open
      if (current()) show(data)
    } finally {
      if (current()) set(false)
    }
  })
  return asking
}
