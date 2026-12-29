import { clients, type Client } from '@fledgent/contracts'
import { useEffect, useState } from 'react'
import { machineInfo } from '../../services/api'

/** Programs are not installed every minute, so one look is enough until the window is opened again. */
let found: Client[] | undefined

/** The clients whose program is on this computer. All of them until that is known. */
export function useHere(): readonly Client[] {
  const [here, set] = useState(found)
  useEffect(() => {
    if (here) return
    let stopped = false
    machineInfo()
      .then((m) => {
        found = clients.filter((c) => m.clients[c])
        if (!stopped) set(found)
      })
      .catch(() => {})
    return () => {
      stopped = true
    }
  }, [])
  return here ?? clients
}
