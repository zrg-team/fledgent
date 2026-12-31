import type { AgentIcon, AgentTerminal, View } from '@fledgent/contracts'
import { createContext, useContext, useRef, type ReactNode } from 'react'
import { bitScene, idleScene, type BitActivity, type BitScene } from '../../app/bitScene'
import { Bot, defaultIcon } from '../../components/Brand'
import { share } from '../../lib/share'
import { isWorkingScene, projectPose } from './projectPose'

type Picture = { n: number; icon: AgentIcon; scene?: BitScene; working: boolean }
const Pictures = createContext<ReadonlyMap<string, Picture>>(new Map())

type Sources = Partial<Pick<BitActivity, 'works' | 'outside' | 'live' | 'notice'>> & {
  /** The running tab only reports live activity for the open project. */
  liveProject?: string
  /** Other projects still have the menu's less frequent updates from other windows. */
  background?: BitActivity['outside']
}

/** Group once. Machine-wide work and unattributed sessions belong to the sidebar only. */
export function picturesOf(
  agents: Pick<View, 'id' | 'icon'>[],
  sessions: AgentTerminal[],
  { works, outside, live, liveProject, background, notice }: Sources = {},
  now = new Date(),
) {
  const byProject = new Map<string, BitActivity>()
  function activity(id: string) {
    let found = byProject.get(id)
    if (!found) {
      found = { sessions: [], works: [], busy: false }
      byProject.set(id, found)
    }
    return found
  }
  for (const session of sessions) activity(session.agent).sessions.push(session)
  for (const job of works ?? []) if (job.id) activity(job.id).works.push(job)
  if (!outside && liveProject && live) activity(liveProject).live = live
  for (const session of outside ?? background ?? []) {
    if (!session.agent) continue
    const own = activity(session.agent)
    if (!own.live) (own.outside ??= []).push(session)
  }
  if (notice?.id) activity(notice.id).notice = notice

  const idle = idleScene(now)
  return new Map(
    agents.map(({ id, icon }, n) => {
      const own = byProject.get(id)
      const scene = own ? bitScene(own, now) : idle
      // A custom working motion can replace the scene, but still plays in the main menu.
      return [id, { n, working: isWorkingScene(scene), ...projectPose(icon ?? defaultIcon(n), scene) }]
    }),
  )
}

export function AgentAvatars({
  pictures,
  children,
}: {
  pictures: ReadonlyMap<string, Picture>
  children: ReactNode
}) {
  // They are worked out again with every answer. Only a figure that looks different is drawn again.
  const last = useRef(pictures),
    old = last.current,
    next = new Map([...pictures].map(([id, picture]) => [id, share(old.get(id), picture)]))
  if (next.size !== old.size || [...next].some(([id, picture]) => old.get(id) !== picture))
    last.current = next
  return <Pictures value={last.current}>{children}</Pictures>
}

/** Members without an explicit project icon inherit the same default as the sidebar. */
export const useProjectIndex = (id?: string) => useContext(Pictures).get(id ?? '')?.n ?? 0

/** The main color of its figure, for what belongs to the agent. */
export const useAgentColor = (id: string) => useContext(Pictures).get(id)?.icon.color

/** Whether it is an agent of the app, and so has a figure. */
export const useIsAgent = (id: string) => useContext(Pictures).has(id)

export function AgentAvatar({ id }: { id: string }) {
  const picture = useContext(Pictures).get(id)
  return <Bot {...(picture ?? { n: 0 })} />
}
