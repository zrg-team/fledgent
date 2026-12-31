import { Check, ChevronDown, Plus, UserRoundPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { matches } from '../../lib/matches'
import { addKitItem, itemState, rightLabel, type KitKind } from './kitItem'
import { MemberIcon } from './MemberIcon'
import { refreshTeam, saveTeam, teamOf, useTeam } from './store'

type Props = { ctx: Ctx; kind: KitKind; name: string }
const labels = {
  inherited: 'fromProject',
  off: 'itemOff',
  private: 'privateSkill',
  available: 'own',
} as const

/** Assign an existing project item without changing installation, inheritance or tool permissions. */
export function AddToMember({ ctx, kind, name }: Props) {
  const { t } = useI18n()
  const { a } = ctx
  const { members, loaded, error } = useTeam(a.id)
  const [open, show] = useState(false)
  const [query, search] = useState('')
  const [saving, wait] = useState('')
  const [problem, fail] = useState('')
  const rows = useMemo(
    () => members.map((m) => ({ m, state: itemState(m, kind, name) })),
    [members, kind, name],
  )
  const count = rows.filter(({ state }) => state === 'added').length

  async function add(id: string) {
    const list = teamOf(a.id).members
    const member = list.find((m) => m.id === id)
    if (!member || saving) return
    const next = addKitItem(member, kind, name)
    if (next === member) return
    wait(id)
    fail('')
    try {
      await saveTeam(
        a.id,
        list.map((m) => (m.id === id ? next : m)),
      )
    } catch (e) {
      fail(String(e))
      await refreshTeam(a.id)
    } finally {
      wait('')
    }
  }

  function row({ m, state }: (typeof rows)[number]) {
    const status =
      state === 'private' && kind === 'servers'
        ? t('team.privateServer')
        : state !== 'added' && t(`team.${labels[state]}`)
    const right =
      kind === 'servers' && t(`team.${rightLabel[m.servers.rights[name] ?? m.servers.right]}`)
    return (
      <li className="row" key={m.id}>
        <MemberIcon member={m} project={a} size={26} />
        <span>
          <b>{m.name}</b>
          {m.title && <small> · {m.title}</small>}
          {(status || right) && (
            <small className="itemState">{[status, right].filter(Boolean).join(' · ')}</small>
          )}
        </span>
        {state === 'added' && (
          <small className="isThere" role="status">
            <Check />
            {t('team.itemAdded')}
          </small>
        )}
        {state !== 'added' && state !== 'private' && (
          <button
            type="button"
            className="btn small soft"
            disabled={!!saving}
            aria-label={t('team.addToNamed', { name: m.name })}
            onClick={() => void add(m.id)}
          >
            <Plus />
            {t(saving === m.id ? 'team.pending' : 'team.addItem')}
          </button>
        )}
      </li>
    )
  }

  function choices() {
    if (error)
      return (
        <>
          <small role="alert">{error}</small>
          <button type="button" className="link" onClick={() => void refreshTeam(a.id)}>
            {t('team.retry')}
          </button>
        </>
      )
    if (!loaded) return <small>{t('team.load')}</small>
    if (!members.length)
      return (
        <div className="between wrap">
          <small>{t('team.noTeam')}</small>
          <button type="button" className="link" onClick={() => ctx.go('team')}>
            {t('team.add')}
          </button>
        </div>
      )
    const many = rows.length > 8
    const visible = many && query ? rows.filter(({ m }) => matches(query, m.name, m.title)) : rows
    return (
      <>
        <small>{t('team.addToOwn')}</small>
        {many && (
          <input
            type="search"
            aria-label={t('team.find')}
            placeholder={t('team.find')}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        )}
        {problem && <small role="alert">{problem}</small>}
        {visible.length ? (
          <ul className="rowList">{visible.map(row)}</ul>
        ) : (
          <small>{t('team.emptyResult')}</small>
        )}
      </>
    )
  }

  return (
    <section className="memberPicker">
      <button type="button" className="btn" aria-expanded={open} onClick={() => show(!open)}>
        <UserRoundPlus />
        {t('team.addToMember')}
        {!!count && <span className="count">{count}</span>}
        <ChevronDown />
      </button>
      {open && choices()}
    </section>
  )
}
