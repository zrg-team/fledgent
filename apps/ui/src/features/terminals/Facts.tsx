import type { AgentIcon, Client, TerminalLook } from '@fledgent/contracts'
import { Bot, GitBranch, SquareTerminal } from 'lucide-react'
import { useMemo, type CSSProperties } from 'react'
import { clients } from '@fledgent/contracts'
import { sessionScene } from '../../app/bitScene'
import { Bot as ProjectIcon, StillBot } from '../../components/Brand'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { projectPose } from '../agents/projectPose'
import { MemberMark } from './MemberMark'
import { sortOf, worksOf, type Mood } from './model'

/** Each session shows its own activity, even when another session of the same project waits. */
export function Who({
  x,
  mood,
  icon,
  motionIndex,
  fresh,
}: {
  x: { client: Client; look?: TerminalLook; agent?: string | null; member?: string }
  mood: Mood
  /** The figure of its project. */
  icon?: AgentIcon
  motionIndex?: number
  fresh?: boolean
}) {
  const { client, look } = x
  const moving = motionIndex !== undefined
  const scene = moving && icon && look && sessionScene(look)
  const pose = useMemo(
    () => moving && icon && projectPose(icon, scene || 'working'),
    [moving, icon, scene],
  )
  const member = x.member ? <MemberMark session={x} icon={icon} /> : undefined
  return (
    <span className="slWho" data-mood={mood} data-fresh={fresh} data-moving={moving} aria-hidden="true">
      {moving && pose ? (
        <ProjectIcon n={motionIndex} {...pose}>
          {member}
        </ProjectIcon>
      ) : (
        (member ?? (icon ? <StillBot icon={icon} /> : <Logo index={clients.indexOf(client)} />))
      )}
      <i className="slLight" />
    </span>
  )
}

/** The name of a project in the color of its figure, so projects can be told apart without a picture. */
export function ProjectName({ name, color }: { name: string; color?: string }) {
  return (
    <span className="slIn" style={{ '--c': color } as CSSProperties}>
      {name}
    </span>
  )
}

/** The project of a session, where the list has several. The small mark before it is its client. */
export function Project({ client, name, color }: { client: Client; name: string; color?: string }) {
  return (
    <span className="slProject" title={name + ' · ' + names[client]}>
      <Logo index={clients.indexOf(client)} />
      <ProjectName {...{ name, color }} />
    </span>
  )
}

/** What tells sessions apart: the branch, what helps them, and that one is in another window. */
export function Facts({ look }: { look?: TerminalLook }) {
  const { t } = useI18n()
  const works = worksOf({ look }),
    of = (sort: string) => works.filter((w) => sortOf(w.kind) === sort).length,
    [helpers, commands] = [of('agent'), of('command')]
  if (!look?.tree && !works.length) return null
  return (
    <span className="slFacts">
      {look?.tree && (
        <span className="slFact" title={t('running.worktree') + ' · ' + look.tree}>
          <GitBranch />
          <span className="cut">{look.tree}</span>
        </span>
      )}
      {helpers > 0 && (
        <span className="slFact" data-fixed title={t('terminals.helpers', { count: helpers })}>
          <Bot />
          {helpers}
        </span>
      )}
      {commands > 0 && (
        <span className="slFact" data-fixed title={t('terminals.commandsRun', { count: commands })}>
          <SquareTerminal />
          {commands}
        </span>
      )}
    </span>
  )
}
