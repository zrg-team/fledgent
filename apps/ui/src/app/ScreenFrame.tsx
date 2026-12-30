import type { Ref } from 'react'
import { translateText } from '@fledgent/i18n'
import { Notice } from '../components/Notice'
import { useI18n } from '../i18n/I18nProvider'
import type { Ctx } from './context'
import { PageFrame } from './PageFrame'
import { screens, type FramedPage } from './screens'

/** A page of an agent that scrolls as a whole. Above it stands what is wrong with the worker. */
export function ScreenFrame({ ctx, page, ref }: { ctx: Ctx; page: FramedPage; ref: Ref<HTMLElement> }) {
  const { t } = useI18n()
  const { a, send } = ctx
  const { enabled, source, interval, error } = a.settings
  const Screen = screens[page]
  return (
    // Each page starts at its top.
    <PageFrame key={page} ref={ref}>
      {error && <Notice kind="warn">{translateText(error, t)}</Notice>}
      {enabled && !a.running && (
        <button
          className="btn"
          style={{ justifySelf: 'start' }}
          onClick={() => send({ op: 'auto', enabled: true, source, interval })}
        >
          {t('app.restartWorker')}
        </button>
      )}
      <Screen key={a.id} ctx={ctx} />
    </PageFrame>
  )
}
