import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'

/** Writes a skill that only this member has. */
export function SkillForm({
  taken,
  add,
  close,
}: {
  taken: string[]
  add: (id: string, body: string) => Promise<boolean>
  close: () => void
}) {
  const { t } = useI18n()
  const [name, set] = useState('')
  const double = taken.includes(name.trim())
  return (
    <form
      className="memberForm"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
        // The panel stays open.
        e.stopPropagation()
        close()
      }}
      onSubmit={(e) => {
        e.preventDefault()
        const body = String(new FormData(e.currentTarget).get('body')).trim()
        if (body && name.trim() && !double) void add(name.trim(), body).then((done) => done && close())
      }}
    >
      <input
        required
        autoFocus
        name="id"
        aria-label={t('team.names')}
        placeholder={t('team.names')}
        maxLength={100}
        pattern="[a-zA-Z][a-zA-Z0-9_\x2d]*"
        value={name}
        onChange={(e) => set(e.target.value)}
      />
      {double && (
        <small role="alert" data-tone="ask">
          {t('team.privateTaken')}
        </small>
      )}
      <textarea
        required
        name="body"
        rows={4}
        maxLength={4000}
        aria-label={t('team.skillBody')}
        placeholder={t('team.skillBody')}
      />
      <div className="flex">
        <button className="btn small primary" disabled={double}>
          {t('team.save')}
        </button>
        <button type="button" className="btn small ghost" onClick={close}>
          {t('team.cancel')}
        </button>
      </div>
    </form>
  )
}
