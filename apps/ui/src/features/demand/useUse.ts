import { useState } from 'react'
import type { Ctx } from '../../app/context'
import type { Supplied } from './rows'

/** Turns one server or skill on or off for this project. The settings of the client stay as they are. */
export function useUse({ send, working }: Ctx) {
  const [pending, wait] = useState(false)
  async function flip({ use }: Supplied) {
    if (!use || pending) return
    wait(true)
    try {
      await send(use.change)
    } finally {
      wait(false)
    }
  }
  return { busy: pending || working, flip: (x: Supplied) => void flip(x) }
}
