import type { TeamMember, View } from '@fledgent/contracts'
import { toText, translateText } from '@fledgent/i18n'
import { Check, LoaderCircle } from 'lucide-react'
import { useEffect, useState, type ReactNode, type RefObject } from 'react'
import type { Ctx } from '../../app/context'
import { defaultIcon, StillBot } from '../../components/Brand'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { matches } from '../../lib/matches'
import { useProjectIndex } from '../agents/AgentAvatars'
import type { KitKind } from './kitItem'
import { MemberIcon } from './MemberIcon'
import { refreshTeam, useTeam } from './store'

export const projectId = '@project'

/** Details and one-click installs show the same project and the same member portraits. */
export function useRecipients(a: View, members: TeamMember[]) {
  const { t } = useI18n()
  const index = useProjectIndex(a.id)
  const project = {
    id: projectId,
    name: t('team.projectTarget', { name: a.name }),
    mark: <StillBot icon={a.icon ?? defaultIcon(index)} />,
  }
  const people = members.map((m) => ({
    id: m.id,
    name: t('team.justMember', { name: m.name }),
    mark: <MemberIcon member={m} project={a} size={22} />,
    about: m.title,
    member: m,
  }))
  return { project, people }
}

export function installation(m: TeamMember, kind: KitKind, name: string, routeKey?: string) {
  const existing = kind === 'skills' ? m.skills.packages : m.servers.keys
  if (existing && Object.hasOwn(existing, name))
    return routeKey && existing[name] !== routeKey ? 'privateServer' : 'installed'
  if (kind === 'skills' && m.skills.own.includes(name)) return 'privateTaken'
  return undefined
}

type Props = {
  ctx: Ctx
  at: RefObject<HTMLElement | null>
  kind: KitKind
  name: string
  routeKey?: string
  note?: ReactNode
  close: () => void
  install: (member?: TeamMember) => Promise<boolean>
}

/** Mount a single menu on demand, outside the card so choosing a row never opens its inspector. */
export function InstallMenu({ ctx, at, kind, name, routeKey, note, close, install }: Props) {
  const { t } = useI18n()
  const { a } = ctx
  const { members, loaded, error } = useTeam(a.id)
  const { project, people } = useRecipients(a, members)
  const [query, search] = useState('')
  const [pending, wait] = useState('')
  const [problem, fail] = useState('')
  const [failed, rejected] = useState(false)
  const [done, finish] = useState('')
  const many = people.length > 8
  const shown =
    many && query ? people.filter(({ member }) => matches(query, member.name, member.title)) : people
  useEffect(() => {
    if (!done) return
    const timer = setTimeout(close, 1600)
    return () => clearTimeout(timer)
  }, [done])

  async function choose(member?: TeamMember) {
    if (pending || done || ctx.working) return
    wait(member?.id ?? projectId)
    fail('')
    rejected(false)
    try {
      if (await install(member)) {
        if (member) finish(member.name)
        else close()
      } else rejected(true)
    } catch (e) {
      fail(translateText(toText(e), t))
      await refreshTeam(a.id)
    } finally {
      wait('')
    }
  }

  function row(item: typeof project & { member?: TeamMember; about?: string }) {
    const { id, mark, member } = item
    const state = member && installation(member, kind, name, routeKey)
    return (
      <button
        key={id}
        type="button"
        role="menuitem"
        disabled={!!pending || !!done || !!state || ctx.working || (!!member && !!error)}
        onClick={() => void choose(member)}
      >
        {mark}
        <span className="pickName">
          <span className="cut">{item.name}</span>
          {state && state !== 'installed' ? (
            <small>{t(`team.${state}`)}</small>
          ) : (
            item.about && <small className="cut">{item.about}</small>
          )}
        </span>
        {pending === id ? (
          <LoaderCircle className="turning" />
        ) : (
          state === 'installed' && <Check aria-label={t('skills.isInstalled')} />
        )}
      </button>
    )
  }
  return (
    <Popover
      at={at}
      close={close}
      label={t('team.installFor')}
      align="right"
      role="menu"
      name="pickMenu installMenu"
    >
      <h3>{t('team.installFor')}</h3>
      {row(project)}
      {!!people.length && (
        <>
          <hr />
          {many && (
            <input
              type="search"
              aria-label={t('team.find')}
              placeholder={t('team.find')}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          )}
          <div className="recipients" role="group" aria-label={t('team.members')}>
            {shown.map(row)}
            {!shown.length && <small>{t('team.emptyResult')}</small>}
          </div>
        </>
      )}
      {!loaded && !error && <small>{t('team.load')}</small>}
      {note && <small className="installNote">{note}</small>}
      {done && (
        <small role="status" className="isThere">
          <Check />
          {t('team.privateInstall', { name: done })}
        </small>
      )}
      {(error || problem || (failed && ctx.error)) && (
        <small role="alert" data-tone="ask">
          {error || problem || translateText(ctx.error, t)}
        </small>
      )}
    </Popover>
  )
}
