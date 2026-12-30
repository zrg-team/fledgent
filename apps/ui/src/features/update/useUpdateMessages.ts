import { useEffect } from 'react'
import type { Notices } from '../notices/useNotices'
import { problemOf, titleOf } from './model'
import { lookOnOpen, updating, useAutomatic, useUpdate } from './store'

/** Looks for a new version when the app opens, and says so for a moment. The list keeps it. */
export function useUpdateMessages(ready: boolean, flash: Notices['flash']) {
  const news = useUpdate(),
    automatic = useAutomatic()
  const { stage, version, failed } = news ?? {}
  useEffect(() => {
    // An older window does not know these questions.
    if (ready) void lookOnOpen().catch(() => {})
  }, [ready])
  useEffect(() => {
    if (!news || !version || failed?.at === 'looking') return
    if (failed) flash({ unread: true, failed: failed.why, say: (t) => problemOf(news, t) ?? '' })
    else if (stage === 'ready')
      flash({
        unread: true,
        say: (t) => titleOf(news, t),
        open: { label: (t) => t('update.reload'), run: () => void updating.place() },
      })
    // It is downloaded by itself.
    else if (stage === 'found' && !automatic)
      flash({
        unread: true,
        say: (t) => titleOf(news, t),
        open: { label: (t) => t('update.get'), run: () => void updating.load() },
      })
  }, [stage, version, failed?.at])
}
