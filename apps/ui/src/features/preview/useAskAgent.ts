import type { AgentTerminal, View } from '@fledgent/contracts'
import { useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { terminal } from '../../services/api'
import { roomFor } from '../terminals/room'
import { sendTo } from '../terminals/send'

/** Gives a request to a session that runs, or starts one with it. The page stays open. */
export function useAskAgent(ctx: Ctx, a: View) {
  const [busy, wait] = useState(false),
    [last, setLast] = useState<string>()
  const lock = useRef(false)
  async function ask(text: string, to: AgentTerminal | undefined) {
    if (lock.current) return false
    lock.current = true
    wait(true)
    try {
      if (to) {
        await sendTo(to.id, text)
        setLast(to.id)
        return true
      }
      const client = ctx.client
      // The client reads the profile when it starts, so that comes first.
      const install = { op: 'install', id: a.id, version: a.version, client } as const
      if (a.profiles[client].state !== 'ready' && !(await ctx.submit(install))) return false
      setLast(await terminal.start({ agent: a.id, client, size: roomFor(), task: text }))
      await ctx.terminals.refresh()
      return true
    } catch (e) {
      ctx.fail(e)
      return false
    } finally {
      lock.current = false
      wait(false)
    }
  }
  return { busy, ask, last }
}
