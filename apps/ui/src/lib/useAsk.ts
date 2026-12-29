import type { Route } from '@fledgent/contracts'
import type { Text } from '@fledgent/i18n'
import { useState } from 'react'
import type { Ctx } from '../app/context'

export type ListState = { asking?: boolean; problem?: Text }

/** Each request starts a server, so only a few run together. */
export const atOnce = 3

/** Why the tools of a server are not there yet, as a text key. */
export function listState(r: Route, state: ListState | undefined, { db }: Ctx) {
  if (state?.asking) return 'freehand.serverCounting'
  if (state?.problem) return 'freehand.serverFailed'
  return r.locked && !db.vault?.unlocked ? 'freehand.serverLocked' : 'freehand.serverUnknown'
}

/** Starts a server that is on and asks for its tools, which also shows that it works. */
export function useAsk(ctx: Ctx) {
  const [lists, setLists] = useState<Record<string, ListState>>({})
  async function ask(key: string) {
    const note = (state: ListState) => setLists((all) => ({ ...all, [key]: state }))
    note({ asking: true })
    note({ problem: await ctx.askTools(key) })
  }
  async function askAll(keys: string[]) {
    const waiting = [...keys]
    async function work() {
      for (let key = waiting.shift(); key; key = waiting.shift()) await ask(key)
    }
    await Promise.all(Array.from({ length: atOnce }, work))
  }
  return { lists, ask, askAll }
}
