export type Driver = 'opfs' | 'idb'
export const diskName = 'fledgent-web-v1'
const key = diskName + '.driver'
const alternate = diskName + '.alternate'
type StorageChoice = Pick<Storage, 'getItem' | 'setItem'>

export function indexedDBOnly(search: string) {
  return new URLSearchParams(search).get('storage') === 'idb'
}

export async function selectDisk(
  storage: StorageChoice,
  probe: () => Promise<boolean>,
  exists: (driver: Driver) => Promise<boolean>,
) {
  const saved = storage.getItem(key)
  if (saved !== null) {
    if ((saved !== 'opfs' && saved !== 'idb') || !(await exists(saved))) throw Error('diskMissing')
    return saved
  }
  const driver = (await probe()) ? 'opfs' : 'idb'
  return driver
}

export function rememberDisk(storage: Pick<Storage, 'setItem'>, driver: Driver, separate = false) {
  storage.setItem(separate ? alternate : key, driver)
}

type DiskInfo = { exists: boolean; complete: boolean; inUse?: boolean }

// A successful scratch probe doesn't guarantee the kernel can acquire its real
// disk. Only a verified first install may fall back automatically. Keep a saved
// OPFS selection intact even when the user explicitly opens IndexedDB.
export async function openWorkspace<T>(
  storage: StorageChoice,
  idbOnly: boolean,
  probe: () => Promise<boolean>,
  inspect: (driver: Driver) => Promise<DiskInfo>,
  mount: (driver: Driver) => Promise<T>,
  waiting: () => void,
  fallback: () => void,
): Promise<{ vm: T; backend: Driver; separate: boolean }> {
  const saved = storage.getItem(key)
  const info = async (driver: Driver) => {
    const state = await inspect(driver)
    if (state.inUse) throw Error('diskLocked')
    return state
  }
  async function openIdb() {
    if (saved === 'idb' || storage.getItem(alternate) === 'idb') {
      if (!(await info('idb')).complete) throw Error('diskMissing')
    }
    const vm = await mount('idb')
    return { vm, backend: 'idb' as const, separate: saved === 'opfs' }
  }
  if (idbOnly || saved === 'idb') return openIdb()
  const backend = await waitForDisk(
    () => selectDisk(storage, probe, async (driver) => (await info(driver)).complete),
    waiting,
  )
  if (backend === 'idb') return openIdb()
  const prior = saved === null ? await inspect('opfs') : undefined
  const fresh = prior && !prior.exists && !prior.inUse && !prior.complete
  const open = () => mount('opfs')
  try {
    const vm = fresh ? await open() : await waitForDisk(open, waiting)
    return { vm, backend, separate: false }
  } catch (error) {
    if (
      !fresh ||
      !(error instanceof Error) ||
      !(
        error.name === 'DiskInUseError' ||
        error.message === 'diskLocked' ||
        error.message === 'diskMissing'
      )
    )
      throw error
    fallback()
    return openIdb()
  }
}

export function canUseOpfs() {
  return new Promise<boolean>((resolve, reject) => {
    const worker = new Worker('./probe.js', { type: 'module' })
    const timer = setTimeout(() => {
      worker.terminate()
      reject(Error('diskProbe'))
    }, 10000)
    worker.onmessage = (event) => {
      clearTimeout(timer)
      worker.terminate()
      resolve(event.data === true)
    }
    worker.onerror = () => {
      clearTimeout(timer)
      worker.terminate()
      reject(Error('diskProbe'))
    }
  })
}

// Unkernel can return a temporary disk instead of throwing on a failed mount.
// Never start project services on that disk.
export function checkMount(
  disks: readonly { persistent: boolean; detached?: boolean; backend?: string; notice?: string }[],
  backend: Driver,
) {
  if (disks.some((disk) => disk.persistent && disk.backend === backend && !disk.detached)) return
  if (disks.some((disk) => /DiskInUseError|\bis in use\b/i.test(disk.notice ?? '')))
    throw Error('diskLocked')
  throw Error('diskMissing')
}

// The document lock can be released before the previous OPFS worker closes its
// exclusive handles. Each failed mount must finish stopping before another try.
export async function waitForDisk<T>(open: () => Promise<T>, waiting: () => void) {
  const until = Date.now() + 12000
  for (;;) {
    try {
      return await open()
    } catch (error) {
      if (
        !(error instanceof Error) ||
        (error.message !== 'diskLocked' && error.name !== 'DiskInUseError')
      )
        throw error
      if (Date.now() >= until) throw Error('diskLocked')
      waiting()
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
}

// IndexedDB allows two writers, but two Linux block caches cannot safely share a disk.
// Queue briefly during reload. Never steal the lock from a running workspace.
export function ownDisk<T extends { vm: { exited: Promise<unknown> } }>(
  boot: () => Promise<T>,
  waiting: () => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const controller = new AbortController()
    const notice = setTimeout(waiting, 200)
    const timeout = setTimeout(() => controller.abort(), 4000)
    const clear = () => {
      clearTimeout(notice)
      clearTimeout(timeout)
    }
    navigator.locks
      .request(diskName, { signal: controller.signal }, async () => {
        clear()
        const guest = await boot()
        resolve(guest)
        await guest.vm.exited
      })
      .catch((error) => {
        clear()
        reject(controller.signal.aborted ? Error('diskLocked') : error)
      })
  })
}
