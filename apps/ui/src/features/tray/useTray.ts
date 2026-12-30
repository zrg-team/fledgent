import type { AgentTerminal } from '@fledgent/contracts'
import { useEffect, useRef } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { trays } from '../../services/api'
import { titleOf, waits } from '../update/model'
import { useUpdate } from '../update/store'
import { newsOf } from './model'
import { useTrayOn } from './store'

/** Tells the icon beside the clock how things stand, and opens the session that somebody selects there. */
export function useTray(ready: boolean, list: AgentTerminal[], open: (id: string) => void) {
  const { t } = useI18n()
  const on = useTrayOn(),
    update = useUpdate()
  // Only what is different is worth a word. Most looks at the sessions find nothing new.
  const news =
    on && ready
      ? JSON.stringify(newsOf(list, update && waits(update) ? titleOf(update, t) : undefined, t))
      : undefined
  useEffect(() => {
    // Without an icon everything else works as before.
    if (news) void trays.tell(JSON.parse(news)).catch(() => {})
  }, [news])

  const follow = useRef(open)
  follow.current = open
  useEffect(() => {
    if (!on) return
    const chosen = (event: Event) => follow.current((event as CustomEvent<string>).detail)
    addEventListener('tray', chosen)
    return () => removeEventListener('tray', chosen)
  }, [on])
}
