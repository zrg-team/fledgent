import { useEffect, useState } from 'react'
import { machineInfo } from '../services/api'
import { useKept } from './kept/kept'
import { foundHere } from './useClients'

/** What is installed on this computer. It is looked at again every time a page needs it. */
export function useMachine() {
  // The page does not start with question marks. `old`: something can have been installed since then.
  const { value: machine, old, keep } = useKept('machine', ''),
    [looking, wait] = useState(false)
  async function look() {
    wait(true)
    try {
      const now = await machineInfo()
      keep(now)
      foundHere(now.clients)
    } catch {
      // Unknown stays unknown. The page says so, and "Check again" is there.
    } finally {
      wait(false)
    }
  }
  useEffect(() => void look(), [])
  return { machine, old, looking, look: () => void look() }
}
