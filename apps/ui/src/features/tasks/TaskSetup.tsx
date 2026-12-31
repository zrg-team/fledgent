import { useState } from 'react'
import type { TaskLocation } from '@fledgent/contracts'
import { ListChecks, LoaderCircle } from 'lucide-react'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { Destination, useTaskSettings } from './location'

/** Tasks is optional. While it is off, its tab asks for the folder first. */
export function TaskSetup({ id, close, done }: { id: string; close: () => void; done: () => void }) {
  const { t } = useI18n()
  const { destination, busy, error, failed, apply } = useTaskSettings(id)
  const [chosen, choose] = useState<TaskLocation>()
  const value = chosen ?? destination
  async function turnOn() {
    if (!(await apply(value))) return
    close()
    done()
  }
  return (
    <Modal title={t('tasks.turnOn')} name="ftSetup" busy={busy} close={close}>
      <p>{t('tasks.setUpBody')}</p>
      <div className="formPart">
        <span className="formName">{t('tasks.taskFolder')}</span>
        <Destination
          value={value}
          change={(next) => {
            failed(false)
            choose(next)
          }}
          fail={() => failed(true)}
          disabled={busy}
        />
      </div>
      {error && (
        <div role="alert">
          <Notice kind="warn">{t('tasks.couldNotOpenThisFolder')}</Notice>
        </div>
      )}
      <div className="formEnd">
        <button className="btn ghost" disabled={busy} onClick={close}>
          {t('common.cancel')}
        </button>
        <button className="btn primary" disabled={busy} onClick={() => void turnOn()}>
          {busy ? <LoaderCircle className="turning" /> : <ListChecks />}
          {t('tasks.turnOn')}
        </button>
      </div>
    </Modal>
  )
}
