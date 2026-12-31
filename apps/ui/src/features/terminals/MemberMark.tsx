import { clients, type AgentIcon, type Client } from '@fledgent/contracts'
import { memo } from 'react'
import { Logo } from '../../components/Logo'
import { MemberIcon } from '../team/MemberIcon'
import { useTeam } from '../team/store'

type Session = {
  agent?: string | null
  client: Client
  member?: string
}

/** Only rendered for visible rows belonging to a member. History can outlive the team or project. */
export const MemberMark = memo(function MemberMark({
  session,
  icon,
}: {
  session: Session
  icon?: AgentIcon
}) {
  const { members } = useTeam(session.agent ?? undefined)
  const member = members.find((m) => m.id === session.member)
  return member ? (
    <MemberIcon member={member} project={{ icon, id: session.agent ?? undefined }} size={24} />
  ) : (
    <Logo index={clients.indexOf(session.client)} />
  )
})
