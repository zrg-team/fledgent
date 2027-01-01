import type { Client, RunOptions, View } from '@fledgent/contracts'
import { useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { terminal } from '../../services/api'
import { roomFor } from '../terminals/room'

/** Starts the agent in the app with its first request, and shows its terminal. */
export function useStart(ctx: Ctx) {
  const [busy, wait] = useState(false)
  const lock = useRef(false)
  async function start(a: View, client: Client, task: string, options?: RunOptions) {
    if (lock.current) return
    lock.current = true
    wait(true)
    try {
      // The client reads the profile when it starts, so that comes first.
      const install = { op: 'install', id: a.id, version: a.version, client } as const
      if (a.profiles[client].state !== 'ready' && !(await ctx.submit(install))) return
      const id = await terminal.start({
        agent: a.id,
        client,
        options,
        size: roomFor(),
        task: task.trim(),
      })
      await ctx.terminals.refresh()
      ctx.openTerminal(id)
    } catch (e) {
      ctx.fail(e)
    } finally {
      lock.current = false
      wait(false)
    }
  }
  return { busy, start }
}
