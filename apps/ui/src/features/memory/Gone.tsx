import type { MemoryGone } from '@fledgent/contracts'
import { toText, type Text, translateText } from '@fledgent/i18n'
import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import type { AppCtx } from '../../app/context'
import { More } from '../../components/More'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { kindIcons } from './kinds'

/** What was deleted here lately. Each one can come back. */
export function Gone({
  ctx,
  list,
  nameOf,
  restored,
}: {
  ctx: AppCtx
  list: MemoryGone[]
  /** The name of the project of each one. Missing where all are from the same. */
  nameOf?: (place: string) => string
  restored: (id: string) => void
}) {
  const { t, fmt } = useI18n()
  const [busy, setBusy] = useState(''),
    [problem, setProblem] = useState<Text>('')
  if (!list.length) return null
  async function restore(token: string) {
    setBusy(token)
    setProblem('')
    try {
      const { id } = await ctx.remember({ op: 'memoryRestore', token })
      if (id) restored(id)
    } catch (e) {
      setProblem(toText(e))
    }
    setBusy('')
  }
  return (
    <div className="memGone">
      <More
        title={
          <>
            {t('memory.deleted')} <small>{fmt.number(list.length)}</small>
          </>
        }
      >
        {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
        <ul className="rowList">
          {list.map((m) => {
            const Icon = kindIcons[m.kind]
            return (
              <li key={m.token} className="row">
                <Icon />
                <span>
                  <b className="cut">{m.title}</b>
                  <small className="cut">
                    {[nameOf?.(m.place), fmt.moment(m.at)].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <button className="btn small" disabled={!!busy} onClick={() => void restore(m.token)}>
                  <RotateCcw />
                  {t('memory.restore')}
                </button>
              </li>
            )
          })}
        </ul>
        <small>{t('memory.deletedKept')}</small>
      </More>
    </div>
  )
}
