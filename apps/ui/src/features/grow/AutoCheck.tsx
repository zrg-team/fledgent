import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { AutoState } from './AutoState'
import { Advanced } from './Advanced'
import { growHint } from './hint'
import { type From, useGrow } from './useGrow'

/**
 * The checkbox that lets the agent write, test, add, update and delete what it learns from here.
 * Its buttons for the same are `manual`. They are in the way as soon as it does that by itself.
 */
export function AutoCheck({ ctx, from, manual }: { ctx: Ctx; from: From; manual?: ReactNode }) {
  const { t } = useI18n()
  const { on, busy, set } = useGrow(ctx, from)
  const box = (
    <div className="autoLearn">
      <label>
        <input
          type="checkbox"
          checked={on}
          disabled={busy}
          onChange={(e) => void set(e.target.checked)}
        />
        {t('grow.check')}
      </label>
      {on ? <AutoState ctx={ctx} from={from} /> : <small>{growHint(from, t)}</small>}
      {on && manual && <Advanced>{manual}</Advanced>}
    </div>
  )
  return (
    <>
      {!on && manual}
      {box}
    </>
  )
}
