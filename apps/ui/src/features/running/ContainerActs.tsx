import type { LiveContainer } from '@fledgent/contracts'
import { Play } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { useActs } from './acts'
import { canStart, nameOf } from './containers'
import { runs } from './runs'
import { StopButton } from './StopButton'

/** Stops a container, or starts it again. Nothing is ever deleted from here. */
export function ContainerActs({ c, words }: { c: LiveContainer; words?: boolean }) {
  const { t } = useI18n()
  const { end, turn } = useActs()
  const [busy, wait] = useState(false)
  const name = nameOf(c)
  const label = t('containers.startIt', { name })
  async function start() {
    wait(true)
    await end(() => turn(c.id, 'start'))
    wait(false)
  }
  return (
    <>
      {canStart(c) && (
        <button
          className={words ? 'btn' : 'iconBtn small'}
          data-tip={words ? undefined : label}
          aria-label={words ? undefined : label}
          disabled={busy}
          onClick={() => void start()}
        >
          <Play />
          {words && t(busy ? 'containers.starting' : 'containers.start')}
        </button>
      )}
      {runs(c) && (
        <StopButton
          end={() => turn(c.id, 'stop')}
          name={name}
          ends={t('containers.stopEnds')}
          stays={t(c.temporary ? 'containers.stopDeletes' : 'containers.stopKeeps')}
          words={words}
        />
      )}
    </>
  )
}
