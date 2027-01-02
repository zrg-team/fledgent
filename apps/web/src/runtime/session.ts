import type { ProjectHost } from '../../../ui/src/services/host'
import type { Wording } from '../text'
import type { boot } from './guest'

type Guest = Pick<Awaited<ReturnType<typeof boot>>, 'request' | 'online'> & {
  vm: { sync(): Promise<boolean> }
}
type Operation = Parameters<ProjectHost['request']>[0]['op']
const writes = new Set<Operation>([
  'filesSave',
  'filesManage',
  'filesTaskSettings',
  'filesWriteNote',
  'filesAddImage',
  'filesRemoveImage',
  'filesRemoveTask',
  'create',
  'setUp',
  'install',
  'removeAgent',
])

// A save is complete only when a flush started after that save has succeeded.
// Coalesce concurrent saves into the next barrier, even if a flush is running.
export function barriers(flush: () => Promise<boolean>, failed: () => void, message: string) {
  let active = Promise.resolve(),
    next: Promise<void> | undefined
  return function sync() {
    if (!next) {
      next = active
        .then(async () => {
          next = undefined
          if (!(await flush())) throw Error('storage')
        })
        .catch(() => {
          failed()
          throw Error(message)
        })
      active = next.catch(() => {})
    }
    return next
  }
}

export function session(guest: Guest, t: Wording, fail: (e: Error) => void) {
  const sync = barriers(
    () => guest.vm.sync(),
    () => fail(Error('storage')),
    t.storage,
  )
  const request: ProjectHost['request'] = async (message) => {
    const operation = message.op
    if (operation === 'previewStill') return Response.json({ ok: true, data: null })
    if (operation === 'previewOpen' || operation === 'previewShow' || operation === 'previewRun')
      throw Error(t.preview)
    if (!guest.online && (operation === 'terminalStart' || operation === 'terminalGet'))
      throw Error(t.offline)
    const response = await guest.request('/rpc', JSON.stringify(message))
    if (writes.has(operation)) await sync()
    return response
  }
  async function lock() {
    await guest.request('/lock', '{}')
    await sync()
  }
  return { sync, request, lock }
}
