import type { Live } from '@fledgent/contracts'
import { useEffect, useState, type ReactNode } from 'react'
import { AgentAvatars, picturesOf } from '../features/agents/AgentAvatars'
import { useWorks } from '../features/notices/useWorks'
import { unseen } from '../lib/sight'
import { bitScene, type BitActivity } from './bitScene'
import { SidePanel } from './SidePanel'
import type { useController } from './useController'

/** One clock and one existing progress subscription for the sidebar and every project. */
export function AppIcons({
  app,
  live,
  children,
}: {
  app: ReturnType<typeof useController>
  live?: Live
  children: ReactNode
}) {
  const { ctx, started, ended } = app
  const { db, terminals, outside } = ctx
  const works = useWorks(started, ended)
  // Some of them ask a client, and that is a session in the list from its first second on.
  const runs = works.flatMap((w) => w.run ?? []).join()
  useEffect(() => void terminals.refresh(), [runs])
  const [, refresh] = useState(0)
  useEffect(() => {
    let timer = 0
    function tick() {
      clearTimeout(timer)
      if (unseen()) return
      refresh((n) => n + 1)
      timer = window.setTimeout(tick, 60000 - (Date.now() % 60000))
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  const now = new Date()
  const activity: BitActivity = {
    sessions: terminals.list,
    works,
    live: live?.sessions,
    outside: outside.watching && outside.ready ? outside.list : undefined,
    busy: app.busy,
    notice: app.notices.latest,
  }
  const pictures = picturesOf(
    db.agents,
    terminals.list,
    { ...activity, liveProject: ctx.a?.id, background: outside.list },
    now,
  )
  return (
    <AgentAvatars pictures={pictures}>
      <SidePanel app={app} works={works} scene={bitScene(activity, now)} />
      {children}
    </AgentAvatars>
  )
}
