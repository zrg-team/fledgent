import { useState } from 'react'
import { useApprovals, answer } from './approvals'
import { useI18n } from '../../i18n/I18nProvider'

export function TeamApprovals({ project, member }: { project: string; member?: string }) {
  const { t } = useI18n()
  const list = useApprovals().filter((a) => a.agent === project && (!member || a.member === member))
  const [error, fail] = useState(false)
  async function resolve(request: string, allow: boolean) {
    try {
      await answer(request, allow)
      fail(false)
    } catch {
      fail(true)
    }
  }
  if (!list.length) return null
  return (
    <div className="teamApprovals" role="alert">
      {list.map((a) => (
        <div key={a.id}>
          <b>
            {a.memberName} · {a.server} / {a.tool}
          </b>
          <pre>{a.arguments}</pre>
          <button className="btn small" onClick={() => void resolve(a.id, false)}>
            {t('team.deny')}
          </button>
          <button className="btn small primary" onClick={() => void resolve(a.id, true)}>
            {t('team.allow')}
          </button>
          {error && <small>{t('team.expired')}</small>}
        </div>
      ))}
    </div>
  )
}
