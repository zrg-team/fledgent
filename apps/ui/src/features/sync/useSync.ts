import type { Guides, SyncLook } from '@fledgent/contracts'
import { useEffect, useMemo } from 'react'
import { localizeSample } from '../../demo/localize'
import { useI18n } from '../../i18n/I18nProvider'
import { useKept } from '../../lib/kept/kept'
import { untilSeen } from '../../lib/sight'
import { demo, syncLook } from '../../services/api'

/** Skills and servers of a client can change outside of the app. A look reads all of them. */
const pause = 60000

/**
 * What the clients of a project do not have in common. Nothing until the first answer. It asks again
 * after a change of the project and of the files in `guides`, which somebody else watches already.
 */
export function useSync(id: string, version: number, guides?: Guides): SyncLook | undefined {
  const { t } = useI18n()
  const { value: own, keep } = useKept('sync', id)
  useEffect(() => {
    if (!guides) return
    let stopped = false,
      asked = 0
    async function look() {
      await untilSeen()
      if (stopped || Date.now() - asked < pause) return
      asked = Date.now()
      try {
        const next = await syncLook(id)
        if (!stopped) keep(next)
      } catch {
        // An older service does not know the question. The page then says nothing about it.
      }
    }
    void look()
    const back = () => void look()
    window.addEventListener('focus', back)
    return () => {
      stopped = true
      window.removeEventListener('focus', back)
    }
  }, [id, version, guides])
  return useMemo(() => (own && demo ? localizeSample(own, t) : own), [own, t])
}
