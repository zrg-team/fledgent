import { usesFreehand } from '@fledgent/contracts'
import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'

/** Says what is different while Freehand is off, with the way to turn it on. */
export function FreehandOff({ ctx, children }: { ctx: Ctx; children: ReactNode }) {
  const { t } = useI18n()
  if (usesFreehand(ctx.a)) return null
  return (
    <Notice kind="warn">
      {children}{' '}
      <button className="link" onClick={() => void ctx.send({ op: 'freehand', enabled: true })}>
        {t('freehand.turnOn')}
      </button>
    </Notice>
  )
}
