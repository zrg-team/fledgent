import type { Guides } from '@fledgent/contracts'
import { useEffect, useMemo, useState } from 'react'
import { localizeSample } from '../../demo/localize'
import { useI18n } from '../../i18n/I18nProvider'
import { unseen } from '../../lib/sight'
import { demo, guides } from '../../services/api'

/** The files can change at any time, also outside of the app. */
const again = 15000

/** The files that the clients read in the project. Nothing until the first answer. */
export function useGuides(id: string, version: number): Guides | undefined {
  const { t } = useI18n()
  const [found, set] = useState<Guides & { id: string }>()
  useEffect(() => {
    let stopped = false
    const look = () => {
      if (unseen()) return
      guides(id)
        .then((next) => {
          if (stopped) return
          // The same answer must not draw the map again.
          const now = { ...next, id }
          set((old) => (JSON.stringify(old) === JSON.stringify(now) ? old : now))
        })
        // An older service does not know the question. The map then has only the own text.
        .catch(() => {})
    }
    look()
    const timer = window.setInterval(look, again)
    window.addEventListener('focus', look)
    return () => {
      stopped = true
      clearInterval(timer)
      window.removeEventListener('focus', look)
    }
  }, [id, version])
  const own = found?.id === id ? found : undefined
  return useMemo(() => (own && demo ? localizeSample(own, t) : own), [own, t])
}
