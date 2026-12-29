import { maxInstructions } from '@fledgent/contracts'
import { Check } from 'lucide-react'
import { useId, useState } from 'react'
import type { Ctx } from '../../app/context'
import { More } from '../../components/More'
import { useI18n } from '../../i18n/I18nProvider'

/** The instructions that the user gives this agent, and all that Fledgent adds to a session. */
export function OwnGuide({ ctx }: { ctx: Ctx }) {
  const { t, fmt } = useI18n()
  const { a, send } = ctx
  const saved = a.policy.instructions ?? ''
  /** Only while it is different. A session that changes the text is then seen at once. */
  const [draft, edit] = useState<string>(),
    [busy, setBusy] = useState(false)
  const field = useId()
  const text = draft ?? saved,
    changed = text.trim() !== saved
  async function save() {
    setBusy(true)
    if (await send({ op: 'instructions', text: text.trim() })) edit(undefined)
    setBusy(false)
  }
  return (
    <>
      <div className="eyeline">{t('guides.ownFor')}</div>
      <h2>{t('guides.own')}</h2>
      <form
        className="ownGuide"
        onSubmit={(e) => {
          e.preventDefault()
          if (changed && !busy) void save()
        }}
      >
        <label htmlFor={field}>{t('guides.ownLabel')}</label>
        <textarea
          id={field}
          rows={11}
          maxLength={maxInstructions}
          value={text}
          placeholder={t('guides.ownHint')}
          onChange={(e) => edit(e.target.value)}
        />
        <div className="between">
          <small>
            {fmt.number(text.length)} / {fmt.number(maxInstructions)}
          </small>
          <button className="btn primary" disabled={!changed || busy}>
            <Check />
            {t('common.save')}
          </button>
        </div>
      </form>
      {a.guidance && (
        <More title={t('guides.all')}>
          <pre className="guideText">{a.guidance}</pre>
        </More>
      )}
    </>
  )
}
