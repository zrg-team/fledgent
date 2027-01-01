import { useEffect, useState, useSyncExternalStore } from 'react'
import type { TaskExclusion, TaskLocation, WorkFolder } from '@fledgent/contracts'
import { toText, translateText, type Translator } from '@fledgent/i18n'
import { demo, workFiles } from '../../services/api'
import { useI18n } from '../../i18n/I18nProvider'

export function inProject(location?: TaskLocation) {
  return location?.mode === 'project' || location?.mode === 'ignored'
}

/** What the systems around a project say, or why nobody asked them. */
export type Exclusion = TaskExclusion | 'checking' | 'chooseFolder' | 'noGit' | 'failed'

/** The systems whose rule counts for more than this project, so the user has to agree first. */
export const asking = (status: Exclusion) =>
  typeof status === 'string' ? [] : status.filter((x) => x.state === 'computer' || x.state === 'team')
/** The first system that can't leave the folder out. */
export const blocking = (status: Exclusion) =>
  typeof status === 'string'
    ? undefined
    : status.find((x) => x.state === 'followed' || x.state === 'missing' || x.state === 'refused')
export const canExclude = (status: Exclusion) =>
  typeof status !== 'string' && status.length > 0 && !blocking(status)
/** Whether a choice still waits for that yes. */
export const unanswered = (value: TaskLocation, status: Exclusion) =>
  value.mode === 'ignored' && asking(status).some((x) => !value.agreed?.includes(x.name))

/** A new project with a repository of its own, before it is there. */
export const gitAlone: TaskExclusion = [{ name: 'git', title: 'Git', state: 'ready' }]

/** Probe only for the current picker, never for all projects in the list. */
export function useTaskExclusion(id?: string, root?: string): Exclusion {
  const [result, set] = useState<{ id?: string; root?: string; status: Exclusion }>()
  useEffect(() => {
    if (demo || (!id && !root)) return
    let latest = 0
    const check = () => {
      const request = ++latest
      const project = id ? { id } : { root: root! }
      void workFiles.exclusion(project).then(
        (status) => request === latest && set({ id, root, status }),
        () => request === latest && set({ id, root, status: 'failed' }),
      )
    }
    check()
    window.addEventListener('focus', check)
    return () => {
      latest++
      window.removeEventListener('focus', check)
    }
  }, [id, root])
  if (!id && !root) return 'chooseFolder'
  if (demo) return gitAlone
  return result && result.id === id && result.root === root ? result.status : 'checking'
}

/** What source control said against a choice. Everything else is a folder that can't be opened. */
export function exclusionProblem(error: unknown) {
  const detail = toText(error)
  return typeof detail !== 'string' && detail.code.startsWith('control') ? detail : undefined
}

/** What a folder of tasks or handoffs says when it could not be read or saved. */
export function folderProblem(
  error: 'tasks.readError' | 'tasks.saveError' | NonNullable<ReturnType<typeof exclusionProblem>>,
  t: Translator,
) {
  return typeof error === 'string' ? t(error) : translateText(error, t)
}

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
    const previous =
      old?.mode === 'ignored' || old?.mode === 'private' || old?.mode === 'custom' ? old.mode : undefined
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

/** Tasks of one project: whether it is on, the folder it had last, and how to change both. */
export function useTaskSettings(id: string) {
  const [busy, wait] = useState(false)
  const { t } = useI18n()
  const [error, failed] = useState<boolean | ReturnType<typeof exclusionProblem>>(false)
  const value = useTaskLocation(id, failed)
  const enabled = !!value && value.mode !== 'off'
  const destination: TaskLocation = enabled
    ? value
    : { mode: value?.previous ?? value?.suggested ?? 'project', folder: value?.folder }

  /** Says whether it worked. */
  async function apply(next?: TaskLocation) {
    wait(true)
    failed(false)
    try {
      if (next) await configure(id, next)
      else await locationOf(id)
      return true
    } catch (e) {
      failed(exclusionProblem(e) ?? true)
      return false
    } finally {
      wait(false)
    }
  }
  const problem = error === true ? t('tasks.couldNotOpenThisFolder') : error && translateText(error, t)
  return { value, enabled, destination, busy, error: problem || undefined, failed, apply }
}
