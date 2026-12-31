import { Check } from 'lucide-react'
import { useState } from 'react'
import { toText, translateText } from '@fledgent/i18n'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import type { KitKind } from './kitItem'
import { Pick } from '../../components/Pick'
import { installation, projectId, useRecipients } from './InstallMenu'
import { installForMember, refreshTeam, useTeam, type MemberInstall } from './store'

/** Never fall back to a project install if a chosen member disappears. */
export function useInstallFor(ctx: Ctx, kind: KitKind, name: string, key?: string, initial?: string) {
  const { t } = useI18n()
  const { a } = ctx
  const { members, loaded, error } = useTeam(a.id)
  const options = useRecipients(a, members)
  const [choice, pick] = useState<string | undefined>(initial)
  const [pending, wait] = useState(false)
  const [problem, fail] = useState('')
  const target = choice ?? (loaded && !error && !members.length ? projectId : '')
  const project = target === projectId
  const member = members.find((m) => m.id === target)
  const state = member && installation(member, kind, name, key)
  const installed = state === 'installed'
  const conflict = state && state !== 'installed' && state
  const disabled = pending || (!project && (!member || !!error || installed || !!conflict))

  async function install(item: MemberInstall, itemName = name) {
    if (!member || disabled) return false
    wait(true)
    fail('')
    try {
      await installForMember(a.id, member.id, itemName, item)
      return true
    } catch (e) {
      fail(translateText(toText(e), t))
      await refreshTeam(a.id)
      return false
    } finally {
      wait(false)
    }
  }

  const field = (
    <label className="installFor">
      {t('team.installFor')}
      <Pick
        label={t(loaded || error ? 'team.chooseTarget' : 'team.load')}
        items={[options.project, ...options.people]}
        chosen={target}
        disabled={pending || ctx.working}
        choose={(id) => {
          pick(id)
          fail('')
        }}
      />
      {member && installed && (
        <small className="isThere" role="status">
          <Check />
          {t('team.privateInstall', { name: member.name })}
        </small>
      )}
      {conflict && <small data-tone="ask">{t(`team.${conflict}`)}</small>}
      {(error || problem) && (
        <small role="alert" data-tone="ask">
          {error || problem}
        </small>
      )}
    </label>
  )
  return { project, member, pending, disabled, installed, install, field }
}
