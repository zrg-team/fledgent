import type { View, WrittenFiles } from '@fledgent/contracts'
import { Share2 } from 'lucide-react'
import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import type { FilesAct } from '../../services/api'

type Learned = NonNullable<WrittenFiles['learned']>

/** What Fledgent has learned by itself. All of it is chosen, and one click is enough. */
export function ShareLearned({
  a,
  learned,
  busy,
  act,
  close,
}: {
  a: View
  learned: Learned
  busy: boolean
  act: (what: FilesAct) => Promise<boolean>
  close: () => void
}) {
  const { t } = useI18n()
  const [without, drop] = useState<string[]>([])
  const chosen = learned.filter((x) => !without.includes(x.text))
  /** Where it comes from, as far as anybody knows. */
  function source({ file, text }: Learned[number]) {
    const rule = a.policy.rules.find((r) => r.text === text),
      skill = a.policy.skills?.find((s) => s.name === text)
    const from = file === 'rules.md' ? rule?.resource : skill?.file,
      count = file === 'rules.md' ? rule?.sessions.length : skill?.source_trajectories.length
    return [
      file !== 'rules.md' && t('projectFiles.about_skill'),
      from
        ? t('projectFiles.fromDocument', { file: from })
        : !!count && t('projectFiles.fromSessions', { count }),
    ]
      .filter(Boolean)
      .join(' · ')
  }
  async function share() {
    // Without names it is everything, also what was learned a moment ago.
    const files = chosen.length === learned.length ? undefined : chosen.map((x) => x.text)
    if (await act({ act: 'share', ...(files && { files }) })) close()
  }
  return (
    <Modal title={t('projectFiles.shareTitle')} name="pfShare" busy={busy} close={close}>
      <p>{t('projectFiles.shareHint')}</p>
      <ul className="rowList pfPicks">
        {learned.map((x) => (
          <li key={x.file + x.text}>
            <label className="row">
              <input
                type="checkbox"
                checked={!without.includes(x.text)}
                onChange={(e) =>
                  drop(e.target.checked ? without.filter((y) => y !== x.text) : [...without, x.text])
                }
              />
              <span>
                <b>{x.text}</b>
                <small>{source(x)}</small>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="formEnd">
        <small>{t('projectFiles.neverCommits')}</small>
        <button className="btn ghost" disabled={busy} onClick={close}>
          {t('common.cancel')}
        </button>
        <button className="btn primary" disabled={busy || !chosen.length} onClick={() => void share()}>
          <Share2 />
          {t('projectFiles.shareSome', { count: chosen.length })}
        </button>
      </div>
    </Modal>
  )
}
