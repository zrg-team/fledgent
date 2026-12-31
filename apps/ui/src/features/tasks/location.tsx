import { useEffect, useState, useSyncExternalStore } from 'react'
import type { TaskLocation, WorkFolder } from '@fledgent/contracts'
import { FolderOpen, ListChecks, LoaderCircle } from 'lucide-react'
import { demo, workFiles, canPick, folder } from '../../services/api'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { Setting } from '../../components/Setting'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'

const locations = new Map<string, WorkFolder>()
const listeners = new Set<() => void>()
const loading = new Map<string, Promise<WorkFolder>>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function locationOf(id: string) {
  const old = locations.get(id)
  if (old) return Promise.resolve(old)
  const request = loading.get(id)
  if (request) return request
  const next = (
    demo
      ? Promise.resolve({
          location: { mode: 'project' as const },
          path: '.tasks',
          handoffs: '~/.fledgent/handoffs/' + id,
        })
      : workFiles.read(id, 'settings')
  )
    .then((result) => {
      locations.set(id, result)
      listeners.forEach((fn) => fn())
      return result
    })
    .finally(() => loading.delete(id))
  loading.set(id, next)
  return next
}
export function useTaskLocation(id?: string, failed?: (error: boolean) => void) {
  useEffect(() => {
    if (id) void locationOf(id).catch(() => failed?.(true))
  }, [id, failed])
  return useSyncExternalStore(subscribe, () => (id ? locations.get(id)?.location : undefined))
}
export async function configure(id: string, location: TaskLocation) {
  await loading.get(id)
  if (demo) {
    const old = locations.get(id)?.location
    const previous = old?.mode === 'private' || old?.mode === 'custom' ? old.mode : undefined
    locations.set(id, {
      location: location.mode === 'off' ? { mode: 'off', previous, folder: old?.folder } : location,
      path: location.folder || (location.mode === 'private' ? '~/.fledgent/tasks/' + id : '.tasks'),
      handoffs: '~/.fledgent/handoffs/' + id,
    })
    listeners.forEach((fn) => fn())
    return
  }
  await workFiles.configure(id, location)
  locations.delete(id)
  await locationOf(id)
}

type FolderProps = {
  value: TaskLocation
  change: (value: TaskLocation) => void
  fail: (e: unknown) => void
}

function TaskFolder({ value, change, fail, disabled }: FolderProps & { disabled?: boolean }) {
  const { t } = useI18n()
  async function pick() {
    try {
      const path = await folder()
      if (path) change({ mode: 'custom', folder: path })
    } catch (e) {
      fail(e)
    }
  }
  return (
    <>
      <select
        aria-label={t('tasks.taskFolder')}
        value={value.mode}
        disabled={disabled}
        onChange={(e) => {
          const mode = e.target.value
          if (mode === 'custom') void pick()
          else if (mode === 'project' || mode === 'private') change({ mode })
        }}
      >
        <option value="project">{t('tasks.inProject')}</option>
        <option value="private">{t('tasks.private')}</option>
        <option value="custom" disabled={!canPick}>
          {value.mode === 'custom' ? t('tasks.customFolder') : t('tasks.chooseAnotherFolder') + '…'}
        </option>
      </select>
      {value.mode === 'custom' && (
        <button
          type="button"
          className="btn small"
          disabled={!canPick || disabled}
          title={value.folder}
          aria-label={t('tasks.chooseAnotherFolder')}
          onClick={pick}
        >
          <FolderOpen />
          <span className="cut">{value.folder}</span>
        </button>
      )}
    </>
  )
}

function Destination(props: FolderProps & { disabled?: boolean }) {
  const { t } = useI18n()
  const { mode } = props.value
  return (
    <div className="ftDest">
      <TaskFolder {...props} />
      {mode !== 'custom' && (
        <small>
          {t(mode === 'private' ? 'tasks.outsideTheProjectFolder' : 'tasks.commitWithYourCodeWhen')}
        </small>
      )}
    </div>
  )
}

export function TaskChoice(props: FolderProps) {
  const { t } = useI18n()
  const { value, change } = props
  const enabled = value.mode !== 'off'
  return (
    <div className="ftChoice">
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={() => change({ mode: enabled ? 'off' : 'project' })}
        />
        {t('app.page_tasks')}
        <small>{t('tasks.oneMarkdownFilePerTask')}</small>
      </label>
      {enabled && <Destination {...props} />}
    </div>
  )
}

/** Tasks of one project: whether it is on, the folder it had last, and how to change both. */
export function useTaskSettings(id: string) {
  const [busy, wait] = useState(false)
  const [error, failed] = useState(false)
  const value = useTaskLocation(id, failed)
  const enabled = !!value && value.mode !== 'off'
  const destination: TaskLocation = enabled
    ? value
    : { mode: value?.previous ?? 'project', folder: value?.folder }

  /** Says whether it worked. */
  async function apply(next?: TaskLocation) {
    wait(true)
    failed(false)
    try {
      if (next) await configure(id, next)
      else await locationOf(id)
      return true
    } catch {
      failed(true)
      return false
    } finally {
      wait(false)
    }
  }
  return { value, enabled, destination, busy, error, failed, apply }
}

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

export function TaskSettings({ id }: { id: string }) {
  const { t } = useI18n()
  const { value, enabled, destination, busy, error, failed, apply } = useTaskSettings(id)

  if (!value && error)
    return (
      <section className="card pad ftSetting">
        <Setting title={t('app.page_tasks')} body={t('tasks.readError')}>
          <button className="btn small" onClick={() => void apply()}>
            {t('tasks.retry')}
          </button>
        </Setting>
      </section>
    )
  return (
    <section className="card pad ftSetting" aria-busy={busy || !value}>
      <Setting title={t('app.page_tasks')} body={t('tasks.settingsHint')}>
        <Toggle
          label={t('app.page_tasks')}
          on={enabled}
          disabled={busy || !value}
          flip={() => void apply(enabled ? { mode: 'off' } : destination)}
        />
      </Setting>
      {(enabled || error) && (
        <Setting title={t('tasks.taskFolder')} body={t('tasks.changingTheFolderOrTurning')}>
          <div className="ftFolder">
            <TaskFolder value={destination} change={apply} fail={() => failed(true)} disabled={busy} />
          </div>
        </Setting>
      )}
      {error && <p role="alert">{t('tasks.couldNotOpenThisFolder')}</p>}
    </section>
  )
}
