import { ArrowRightLeft } from 'lucide-react'
import type { Run } from './model'
import { dialog } from './dialog'
import { useI18n } from '../../i18n/I18nProvider'

export function HandoffButton({
  id,
  run,
  onOpen,
  words,
}: {
  id?: string | null
  run?: Run
  onOpen?: () => void
  words?: boolean
}) {
  const { t: tr } = useI18n()

  if (!id) return null
  const label = run ? tr('tasks.handoff') : tr('tasks.handoffs')
  return (
    <button
      className={!run ? 'slMore' : words ? 'btn' : 'iconBtn'}
      aria-label={label}
      data-tip={run && !words ? label : undefined}
      aria-haspopup="dialog"
      onClick={() => {
        onOpen?.()
        dialog({ id, run, view: run ? 'run' : 'library' })
      }}
    >
      <ArrowRightLeft />
      {(!run || words) && <span>{label}</span>}
    </button>
  )
}
