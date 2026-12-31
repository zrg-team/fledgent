import { ArrowLeft, ChevronRight } from 'lucide-react'
import type { Ref } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import type { AgentPage } from './context'
import { isInner, tabOf } from './tabs'

/**
 * The row below the tabs: what the open page has to say and to offer, see PageBar.tsx. A page without
 * a tab has its name here, and a page that opens from another one also the way back.
 */
export function ViewBar({
  page,
  back,
  place,
}: {
  page: AgentPage
  /** Opens the page that it belongs to. */
  back: () => void
  place: Ref<HTMLDivElement>
}) {
  const { t } = useI18n()
  const name = t(page === 'settings' ? 'app.agentSettings' : `app.page_${page}`)
  return (
    <div className="viewBar">
      {isInner(page) ? (
        <h1 className="bread">
          <button onClick={back}>
            <ArrowLeft />
            {t(`app.page_${tabOf(page) ?? 'home'}`)}
          </button>
          <ChevronRight />
          {name}
        </h1>
      ) : (
        <h1 className={tabOf(page) ? 'hide' : 'bread'}>{name}</h1>
      )}
      <div className="barRest" ref={place} />
    </div>
  )
}
