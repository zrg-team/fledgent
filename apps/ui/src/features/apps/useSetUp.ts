import { type App, type Client, type PartState, type View } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useEffect, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { progress } from '../../services/api'
import type { Choice } from './useChoice'

export type Plan = { client: Client } & ({ agent: View } | { name: string; root: string; git: boolean })
export type Run = {
  /** Missing while the folder is being made. */
  id?: string
  name: string
  client: Client
  /** The folder is new, so it is a part of the list. */
  fresh: boolean
  parts: Record<string, PartState>
  done: boolean
  problem: Text
}

/** Sets up an app in a project, and follows its parts one by one. */
export function useSetUp(ctx: Ctx, app: App, choice: Choice) {
  const [run, set] = useState<Run>(),
    [problem, fail] = useState<Text>('')
  const live = useRef(true)
  const change = (next: Partial<Run>) => live.current && set((old) => old && { ...old, ...next })

  useEffect(() => {
    live.current = true
    // The page was left while the setup went on, so it takes up the thread again.
    void progress().then((works) => {
      const work = works?.find((w) => w.op === 'useApp' && w.agent === app.id && w.id)
      const a = ctx.db.agents.find((x) => x.id === work?.id)
      if (!work || !a || !live.current) return
      set({
        id: a.id,
        name: a.name,
        client: a.client,
        fresh: false,
        parts: work.parts ?? {},
        done: false,
        problem: '',
      })
    })
    return () => {
      live.current = false
    }
  }, [])

  const { id, done } = run ?? {}
  useEffect(() => {
    if (!id || done) return
    let seen = false
    const timer = setInterval(async () => {
      const work = (await progress())?.find((w) => w.op === 'useApp' && w.id === id)
      if (work?.parts) change({ parts: work.parts })
      if (work) seen = true
      // It ended, and nobody else on this page waits for it.
      else if (seen && !waiting.current) {
        ctx.refresh()
        change({ done: true })
      }
    }, 300)
    return () => clearInterval(timer)
  }, [id, done])

  const waiting = useRef(false)
  async function start(plan: Plan) {
    fail('')
    const fresh = !('agent' in plan)
    const name = 'agent' in plan ? plan.agent.name : plan.name
    set({ name, client: plan.client, fresh, parts: {}, done: false, problem: '' })
    waiting.current = true
    try {
      const a =
        'agent' in plan
          ? plan.agent
          : await ctx.addProject({
              op: 'create',
              name: plan.name,
              root: plan.root,
              client: plan.client,
              make: { git: plan.git },
            })
      change({ id: a.id })
      const why = await ctx.setUp({
        op: 'useApp',
        id: a.id,
        version: a.version,
        app: app.id,
        client: plan.client,
        brief: choice.brief.trim() === app.brief ? undefined : choice.brief.trim() || undefined,
        skills: choice.skills,
        tools: choice.tools,
        risks: choice.risks.length ? choice.risks : undefined,
      })
      change({ done: true, problem: why })
    } catch (e) {
      // No project was made, so the form comes back with the reason.
      if (live.current) {
        set(undefined)
        fail(toText(e))
      }
    } finally {
      waiting.current = false
    }
  }
  return { run, problem, start, close: () => set(undefined) }
}
