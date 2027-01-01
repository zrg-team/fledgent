import type { Machine } from '@fledgent/contracts'
import { useEffect, useState } from 'react'
import { machineInfo } from '../services/api'
import { foundHere } from './useClients'

/** Kept while the app is open, so the next page does not start with question marks. */
let known: Machine | undefined

/** What is installed on this computer. It is looked at again every time a page needs it. */
export function useMachine() {
  const [machine, show] = useState(known),
    [looking, wait] = useState(false)
  async function look() {
    wait(true)
    try {
      known = await machineInfo()
      show(known)
      foundHere(known.clients)
    } catch {
      // Unknown stays unknown. The page says so, and "Check again" is there.
    } finally {
      wait(false)
    }
  }
  useEffect(() => void look(), [])
  return { machine, looking, look: () => void look() }
}
