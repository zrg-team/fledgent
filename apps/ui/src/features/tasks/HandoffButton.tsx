import { ArrowRightLeft } from 'lucide-react'
import type { Run } from './model'
import { dialog } from './dialog'
import { useI18n } from '../../i18n/I18nProvider'

export function HandoffButton({ id, run }: { id?: string | null; run?: Run }) {
  const { t: tr } = useI18n()

  if (!id) return null
  const label = run ? tr('tasks.handoff') : tr('tasks.handoffs')
  return (
    <button
      className={run ? 'iconBtn' : 'btn ghost ftGlobal'}
      aria-label={label}
      data-tip={label}
      onClick={() => dialog({ id, run, view: run ? 'run' : 'library' })}
    >
      <ArrowRightLeft />
      {!run && <span>{label}</span>}
    </button>
  )
}
