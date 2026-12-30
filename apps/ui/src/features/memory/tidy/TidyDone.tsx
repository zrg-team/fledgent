import { RotateCcw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import type { Made } from './model'
import { Versions } from './Versions'

/** So long the button for all of them asks whether that is meant. */
const asks = 4000

/** The memories that were improved lately, by Fledgent or by the user, and the way back from each. */
export function TidyDone({
  list,
  nameOf,
  busy,
  undo,
  open,
}: {
  list: Made[]
  /** Only on the page for all places. */
  nameOf?: (place: string) => string
  busy: boolean
  undo: (tokens: string[]) => void
  open: (id: string) => void
}) {
  const { t, fmt } = useI18n()
  const [sure, ask] = useState(false)
  useEffect(() => {
    if (!sure) return
    const timer = setTimeout(() => ask(false), asks)
    return () => clearTimeout(timer)
  }, [sure])
  if (!list.length) return null
  function all() {
    ask(!sure)
    // The order in which they were made. The last one is taken back first.
    if (sure) undo(list.map((d) => d.token).reverse())
  }
  return (
    <section>
      <div className="tidyBar">
        <h3>
          {t('tidy.done')}
          <small>{fmt.number(list.length)}</small>
        </h3>
        {list.length > 1 && (
          <button className={'btn small ' + (sure ? 'danger' : 'ghost')} disabled={busy} onClick={all}>
            <RotateCcw />
            {t(sure ? 'tidy.restoreSure' : 'tidy.restoreAll', { count: list.length })}
          </button>
        )}
      </div>
      <Versions list={list} nameOf={nameOf} busy={busy} undo={undo} open={open} />
      <small>{t('tidy.doneHint')}</small>
    </section>
  )
}
