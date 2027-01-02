import { demo, native } from '../../services/api'

/**
 * The answers in the storage of the browser. Unlike localStorage it is read beside the page, and holds as
 * much as many projects need. Nothing here may stop the page: without this storage it waits for its
 * answers, as it does at the very first start.
 */
// In a browser, each start of the app has another address, and so a storage of its own.
export const able = native && !demo

const table = 'answers'
/** Comes from `scripts/ui.mjs`. */
declare const answersForm: string | undefined
/** Answers can look different after an update of the app. Only those of the same form are used. */
const form = typeof answersForm === 'undefined' ? '' : answersForm
/** Nobody has asked for that for so long. */
const over = 30 * 86400000
/** A longer one takes more time to read than it saves. */
const most = 2_000_000
type Row = { key: string; form: string; at: number; text: string }

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
let opening: Promise<IDBDatabase> | undefined
function open() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('fledgent', 1)
    request.onupgradeneeded = () =>
      request.result.createObjectStore(table, { keyPath: 'key' }).createIndex('at', 'at')
    request.onsuccess = () => {
      const db = request.result
      // A newer window needs it in another form.
      db.onversionchange = () => {
        db.close()
        opening = undefined
      }
      db.onclose = () => (opening = undefined)
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  })
  return opening
}
const rows = async (mode: IDBTransactionMode) =>
  // It is only a copy, so nobody waits until it is safe on the disk.
  (await open()).transaction(table, mode, { durability: 'relaxed' }).objectStore(table)

/** All answers whose key begins like this. */
export async function read(start: string): Promise<[key: string, value: unknown][]> {
  const all: Row[] = await done(
    (await rows('readonly')).getAll(IDBKeyRange.bound(start, start + '\uffff')),
  )
  return all.filter((row) => row.form === form).map((row) => [row.key, JSON.parse(row.text)])
}

/** Without a value, or with one that is too long, the old one goes. */
export async function write(values: Map<string, unknown>) {
  const at = Date.now(),
    texts = [...values].map(([key, value]) => [key, value && JSON.stringify(value)] as const),
    to = await rows('readwrite')
  for (const [key, text] of texts)
    if (typeof text === 'string' && text.length <= most) to.put({ key, form, at, text } satisfies Row)
    else to.delete(key)
}

export async function remove(fits: (key: string) => boolean) {
  const from = await rows('readwrite')
  for (const key of await done(from.getAllKeys())) if (fits(String(key))) from.delete(key)
}
export async function removeOld() {
  const from = await rows('readwrite'),
    keys = await done(from.index('at').getAllKeys(IDBKeyRange.upperBound(Date.now() - over)))
  for (const key of keys) from.delete(key)
}
