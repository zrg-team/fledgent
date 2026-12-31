import type { Client } from '@fledgent/contracts'
import { ArrowRightLeft, ChevronDown, X } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { part } from '../../lib/part'
import type { Handoff } from './model'

// Opening a launch form should not start a scan of the project's history.
const Picker = part(() => import('./ChooseHandoff').then((m) => m.HandoffPicker))

export type Selection = {
  note: Handoff
  usedBy: (id: string, client: Client) => void
}

export function SelectHandoff({
  ctx,
  task,
  value,
  choose,
  disabled,
}: {
  ctx: Ctx
  task?: string
  value?: Selection
  choose: (next?: Selection) => void
  disabled?: boolean
}) {
  const { t, fmt } = useI18n()
  const [open, show] = useState(false)
  const note = value?.note
  const label = note ? t('tasks.changeHandoff') : t('tasks.chooseAHandoff')
  const about = note && [note.run.title, names[note.run.client], fmt.time(note.saved)].join(' · ')
  return (
    <div className="ftSelectHandoff">
      <button
        type="button"
        className={note ? 'btn small soft' : 'btn small'}
        aria-haspopup="dialog"
        aria-label={note ? label + ' · ' + about : label}
        title={about ?? label}
        disabled={disabled}
        onClick={() => show(true)}
      >
        <ArrowRightLeft />
        <span className="cut">{note?.run.title || label}</span>
        {note && <ChevronDown />}
      </button>
      {note && (
        <button
          type="button"
          className="iconBtn small"
          disabled={disabled}
          aria-label={t('tasks.removeHandoff')}
          data-tip={t('tasks.removeHandoff')}
          onClick={() => choose()}
        >
          <X />
        </button>
      )}
      {open && (
        <Picker
          ctx={ctx}
          task={task}
          selected={note?.name}
          dismiss={() => show(false)}
          choose={(next) => {
            show(false)
            choose(next)
          }}
        />
      )}
    </div>
  )
}
