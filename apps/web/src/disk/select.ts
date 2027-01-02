export type Driver = 'opfs' | 'idb'
export const diskName = 'fledgent-web-v1'
const key = diskName + '.driver'

export async function selectDisk(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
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

export function rememberDisk(storage: Pick<Storage, 'setItem'>, driver: Driver) {
  storage.setItem(key, driver)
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

// IndexedDB allows two writers, but two independent Linux block caches cannot safely share a disk.
export function ownDisk<T>(boot: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    navigator.locks
      .request(diskName, { ifAvailable: true }, async (lock) => {
        if (!lock) throw Error('diskLocked')
        resolve(await boot())
        // The browser releases the lock when this document is destroyed.
        await new Promise<void>(() => {})
      })
      .catch(reject)
  })
}
