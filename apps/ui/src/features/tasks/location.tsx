import { useEffect, useState, useSyncExternalStore } from 'react'
import type { TaskLocation, WorkFolder } from '@fledgent/contracts'
import { FolderOpen, ListChecks, ChevronDown } from 'lucide-react'
import { demo, workFiles, canPick, folder } from '../../services/api'
import { Modal } from '../../components/Modal'
import type { Ctx } from '../../app/context'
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
export function useTaskLocation(id?: string) {
  useEffect(() => {
    if (id) void locationOf(id).catch(() => {})
  }, [id])
  return useSyncExternalStore(subscribe, () => (id ? locations.get(id)?.location : undefined))
}
export async function configure(id: string, location: TaskLocation) {
  await loading.get(id)
  if (!demo) await workFiles.configure(id, location)
  locations.delete(id)
  if (demo)
    locations.set(id, {
      location,
      path: location.folder || (location.mode === 'private' ? '~/.fledgent/tasks/' + id : '.tasks'),
      handoffs: '~/.fledgent/handoffs/' + id,
    })
  await locationOf(id)
  listeners.forEach((fn) => fn())
}
export function TaskChoice({
  value,
  change,
  fail,
}: {
  value: TaskLocation
  change: (value: TaskLocation) => void
  fail: (e: unknown) => void
}) {
  const { t: tr } = useI18n()

  const enabled = value.mode !== 'off'
  async function pick() {
    try {
      const path = await folder()
      if (path) change({ mode: 'custom', folder: path })
    } catch (e) {
      fail(e)
    }
  }
  return (
    <div className="ftChoice">
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={() => change({ mode: enabled ? 'off' : 'project' })}
        />
        {tr('app.page_tasks')}
        <small>{tr('tasks.oneMarkdownFilePerTask')}</small>
      </label>
      {enabled && (
        <div className="ftDest">
          <select
            aria-label={tr('tasks.taskFolder')}
            value={value.mode}
            onChange={(e) =>
              e.target.value === 'custom'
                ? void pick()
                : change({ mode: e.target.value as TaskLocation['mode'] })
            }
          >
            <option value="project">
              {tr('tasks.inProject')} {' · .tasks/'}
            </option>
            <option value="private">
              {tr('tasks.private')} {' · Fledgent'}
            </option>
            <option value="custom" disabled={!canPick}>
              {tr('tasks.chooseAnotherFolder')}…
            </option>
          </select>
          {value.mode === 'custom' ? (
            <button type="button" className="btn small" onClick={pick}>
              <FolderOpen />
              <span className="cut">{value.folder}</span>
            </button>
          ) : (
            <small>
              {value.mode === 'private'
                ? tr('tasks.outsideTheProjectFolder')
                : tr('tasks.commitWithYourCodeWhen')}
            </small>
          )}
        </div>
      )}
    </div>
  )
}
export function TaskSettings({ ctx, compact = false }: { ctx: Ctx; compact?: boolean }) {
  const { t: tr } = useI18n()

  const value = useTaskLocation(ctx.a.id)
  const [draft, set] = useState<TaskLocation>(),
    [busy, wait] = useState(false),
    [error, failed] = useState(false)
  async function apply() {
    if (!draft) return
    wait(true)
    try {
      await configure(ctx.a.id, draft)
      set(undefined)
      if (compact && draft.mode === 'off') ctx.go('home')
    } catch {
      failed(true)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <button
        type="button"
        className={compact ? 'btn ghost ftLocation' : 'card pad ftSetting'}
        onClick={() => {
          failed(false)
          set(value ?? { mode: 'off' })
        }}
      >
        {compact ? <FolderOpen /> : <ListChecks />}
        {!compact && <strong>{tr('app.page_tasks')}</strong>}
        <span className="cut">
          {!value || value.mode === 'off'
            ? tr('tasks.off')
            : value.mode === 'project'
              ? '.tasks/'
              : value.folder || 'Fledgent'}
        </span>
        <ChevronDown />
      </button>
      {draft && (
        <Modal title={tr('app.page_tasks')} busy={busy} close={() => set(undefined)} name="ftModal">
          <TaskChoice value={draft} change={set} fail={() => failed(true)} />
          <p>{tr('tasks.changingTheFolderOrTurning')}</p>
          {error && <p role="alert">{tr('tasks.couldNotOpenThisFolder')}</p>}
          <div className="formEnd">
            <button className="btn" disabled={busy} onClick={() => set(undefined)}>
              {tr('common.cancel')}
            </button>
            <button className="btn primary" disabled={busy} onClick={apply}>
              {tr('tasks.save')}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
