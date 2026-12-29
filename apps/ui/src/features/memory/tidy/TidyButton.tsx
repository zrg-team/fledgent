import type { MemoryTidy } from '@fledgent/contracts'
import { LoaderCircle, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ToolButton } from '../../../components/shelf/ToolRow'
import { useI18n } from '../../../i18n/I18nProvider'
import { countOf } from './model'

/** The suggestions that the button has already pointed at. */
const told = new Set<string>()

/**
 * Opens the suggestions beside the page. As soon as some wait for the user, it says so and stands out.
 * Until then it leads to the look that finds them.
 */
export function TidyButton({
  of,
  open,
  flip,
}: {
  of?: MemoryTidy
  /** They are beside the page now. */
  open: boolean
  flip: () => void
}) {
  const { t } = useI18n()
  const busy = !!of?.run,
    count = countOf(of),
    waits = count > 0 && !busy
  // A light runs over it once for new ones, and not every time that somebody comes back to the list.
  const [isNew, setNew] = useState(false)
  useEffect(() => {
    if (!waits) return
    const ids = of!.places.flatMap((p) => p.changes.map((c) => c.id))
    if (ids.some((id) => !told.has(id))) setNew(true)
    for (const id of ids) told.add(id)
  }, [of, waits])
  return (
    <span className="tidyCall" data-new={isNew} onAnimationEnd={() => setNew(false)}>
      <ToolButton
        icon={busy ? LoaderCircle : Sparkles}
        name={t(busy ? 'tidy.running' : waits ? 'tidy.review' : 'tidy.open')}
        more={waits ? t('tidy.reviewTip', { count }) : t('tidy.openTip')}
        count={count}
        main={waits}
        soft
        on={open}
        busy={busy}
        disabled={false}
        onClick={flip}
      />
    </span>
  )
}
