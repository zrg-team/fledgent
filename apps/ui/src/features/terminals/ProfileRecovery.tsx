import type { Client, ProfileReview } from '@fledgent/contracts'
import { toText, translateText } from '@fledgent/i18n'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { startable } from '../../lib/here'
import { profileReview } from '../../services/api'

export function ProfileRecovery({
  ctx,
  client,
  choose,
}: {
  ctx: Ctx
  client: Client
  choose?: (client: Client) => void
}) {
  const { t } = useI18n()
  const { a } = ctx
  const [review, show] = useState<ProfileReview>()
  const [problem, report] = useState('')
  const [busy, wait] = useState(false)
  async function read() {
    wait(true)
    report('')
    try {
      show(await profileReview(a.id, client))
    } catch (e) {
      report(translateText(toText(e), t))
    } finally {
      wait(false)
    }
  }
  async function restore(change: ProfileReview) {
    wait(true)
    try {
      if (
        !(await ctx.submit({
          op: 'restoreProfile',
          id: a.id,
          version: a.version,
          client,
          revision: change.revision,
        }))
      ) {
        show(undefined)
        report(t('terminals.reviewAgain'))
      }
    } finally {
      wait(false)
    }
  }
  return (
    <Notice kind="warn">
      {t('terminals.modified')} <code>{a.profiles[client].path}</code>
      {review ? (
        <div className="profileComparison">
          <p>
            {t('terminals.backupProfile')} <code>{review.backup}</code>
          </p>
          <div className="folderRecovery">
            <button type="button" className="btn small" disabled={busy} onClick={() => show(undefined)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn small primary"
              disabled={busy}
              onClick={() => restore(review)}
            >
              {t('terminals.restoreProfile')}
            </button>
          </div>
          <div>
            <strong>{t('terminals.currentProfile')}</strong>
            <pre tabIndex={0}>{review.current}</pre>
          </div>
          <div>
            <strong>{t('terminals.newProfile')}</strong>
            <pre tabIndex={0}>{review.replacement}</pre>
          </div>
        </div>
      ) : (
        <div className="folderRecovery">
          <button type="button" className="btn small" disabled={busy} onClick={read}>
            {t('terminals.reviewProfile')}
          </button>
          {choose &&
            startable(a).map((c) => (
              <button
                className="btn small"
                type="button"
                disabled={busy}
                key={c}
                onClick={() => choose(c)}
              >
                {t('terminals.useInstead', { client: names[c] })}
              </button>
            ))}
        </div>
      )}
      {problem && <p role="alert">{problem}</p>}
    </Notice>
  )
}
