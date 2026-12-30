import type { Client } from '@fledgent/contracts'
import { Bot, GitBranch, SquareTerminal } from 'lucide-react'
import { clients } from '@fledgent/contracts'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { AgentAvatar } from '../agents/AgentAvatars'
import { sortOf, worksOf, type Mood } from './model'
import type { TerminalLook } from '@fledgent/contracts'

/** Who works: the client on the page of one project, and the project where there are several. */
export function Who({
  client,
  mood,
  agent,
  fresh,
}: {
  client: Client
  mood: Mood
  agent?: string
  fresh?: boolean
}) {
  return (
    <span className="slWho" data-mood={mood} data-fresh={fresh} aria-hidden="true">
      {agent ? <AgentAvatar id={agent} /> : <Logo index={clients.indexOf(client)} />}
      <i className="slLight" />
    </span>
  )
}

/** The project of a session, where the list has several. The small mark before it is its client. */
export function Project({ client, name }: { client: Client; name: string }) {
  return (
    <span className="slProject" title={name + ' · ' + names[client]}>
      <Logo index={clients.indexOf(client)} />
      <span className="cut">{name}</span>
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
