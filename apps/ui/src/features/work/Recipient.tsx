import type { Client, TeamMember } from '@fledgent/contracts'
import { Check, ChevronDown } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { clientsHere } from '../../lib/here'
import { AgentAvatar } from '../agents/AgentAvatars'
import type { Aim } from '../team/Composer'
import { MemberIcon } from '../team/MemberIcon'
import { clientOf, type Route } from './model'

/** More members than these get a field to search them. */
const many = 8

/** One menu for who gets the next message, and with which client. */
export function Recipient({
  ctx,
  members,
  route,
  aim,
  mentioned,
  choose,
}: {
  ctx: Ctx
  members: TeamMember[]
  route: Route
  aim: Aim
  /** The text says who it is, so there is nothing to choose. */
  mentioned: boolean
  choose: (route: Route) => void
}) {
  const { t } = useI18n()
  const { a } = ctx
  const at = useRef<HTMLButtonElement>(null)
  const [open, toggle] = useState(false)
  const [filter, search] = useState('')
  const face = (member?: TeamMember) =>
    member ? <MemberIcon project={a} member={member} size={26} /> : <AgentAvatar id={a.id} />
  const who = (
    <>
      {face(aim.member)}
      <span className="cut">
        {aim.name} · {names[aim.client]}
      </span>
    </>
  )
  if (mentioned) return <span className="whom addressed">{who}</span>
  const list = clientsHere(a),
    usual = clientOf(a, members, { member: route.member }),
    wanted = filter.trim().toLowerCase()
  const row = (key: string, on: boolean, pick: () => void, inside: ReactNode) => (
    <button
      type="button"
      className="who"
      key={key}
      role="menuitemradio"
      aria-checked={on}
      onClick={() => {
        pick()
        toggle(false)
      }}
    >
      <i className="tickBox round">
        <Check />
      </i>
      {inside}
    </button>
  )
  const with_ = (client?: Client) =>
    choose(client ? { member: route.member, client } : { member: route.member })
  return (
    <>
      <button
        type="button"
        className="whom"
        ref={at}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t('work.to', { name: aim.name, client: names[aim.client] })}
        onClick={() => {
          search('')
          toggle(!open)
        }}
      >
        {who}
        <ChevronDown />
      </button>
      {open && (
        <Popover
          at={at}
          name="teamPage"
          label={t('questions.who')}
          role="menu"
          close={() => toggle(false)}
        >
          <div id="pop" className="people workPeople">
            {members.length > many && (
              <input
                type="search"
                aria-label={t('questions.search')}
                placeholder={t('questions.search')}
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
            )}
            <div className="pickList" role="group" aria-label={t('questions.who')}>
              {!wanted &&
                row(
                  'main',
                  !route.member,
                  () => choose({}),
                  <>
                    {face()}
                    <span className="cut">{t('terminals.mainAgent')}</span>
                    <small className="cut">{t('work.mainAbout')}</small>
                  </>,
                )}
              {members
                .filter((m) => !wanted || (m.name + ' ' + m.title).toLowerCase().includes(wanted))
                .map((m) =>
                  row(
                    m.id,
                    route.member === m.id,
                    () => choose({ member: m.id }),
                    <>
                      {face(m)}
                      <span className="cut">{m.name}</span>
                      <small className="cut">{m.title}</small>
                    </>,
                  ),
                )}
            </div>
            {list.length > 1 && (
              <div className="workClients" role="group" aria-label={t('common.chooseClient')}>
                {row(
                  'usual',
                  !route.client,
                  () => with_(),
                  <>
                    <span className="cut">
                      {t(route.member ? 'work.preferred' : 'terminals.projectDefault')}
                    </span>
                    <small className="cut">{names[usual]}</small>
                  </>,
                )}
                {list.map((c) =>
                  row(c, route.client === c, () => with_(c), <span className="cut">{names[c]}</span>),
                )}
              </div>
            )}
          </div>
        </Popover>
      )}
    </>
  )
}
