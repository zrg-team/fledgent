import { imageTypes, maxImageBytes } from '@fledgent/contracts'
import type { Images } from '../../components/writing/images'
import { dataUrl } from '../../lib/files'
import { demo, workFiles } from '../../services/api'
import { imagesIn, taskId, type Task } from './model'
import type { Folder } from './store'
import type { Work } from './work'

/** Images stay in memory until the task or checklist step is added. */
export type Drafts = Map<string, File>

/** The folder of the tasks. */
type Place = Pick<Folder<'tasks'>, 'id' | 'path'>
const keyOf = ({ id, path }: Place, src: string) => JSON.stringify([id, path, src])

/** Images waiting for a task save, from a new step or an edit that can be undone. */
const held = new Map<string, File>()
/** Files that are being written. */
const writing = new Map<string, Promise<unknown>>()
/** Images that were shown lately. They can be large, so only a few stay. */
const recent = new Map<string, Promise<string>>()
const most = 16
/** The sample has no folder. */
const samples = new Map<string, File>()

/** `file` is one that was just added. It is shown before it is in the folder. */
function read(place: Place, src: string, file?: File) {
  const key = keyOf(place, src)
  const old = recent.get(key)
  file ??= held.get(key)
  const url = old ?? (file ? dataUrl(file) : workFiles.image(place.id, src))
  recent.delete(key)
  recent.set(key, url)
  // It can be there the next time, for example after a pull.
  if (!old) url.catch(() => recent.get(key) === url && recent.delete(key))
  if (recent.size > most) recent.delete(recent.keys().next().value!)
  return url
}
async function write({ id, path }: Place, src: string, file: File) {
  if (demo) return void samples.set(src, file)
  const key = keyOf({ id, path }, src)
  const done = read({ id, path }, src, file).then((url) =>
    workFiles.addImage(id, path, src.split('/').pop()!, url.split(',')[1]),
  )
  writing.set(key, done)
  await done.finally(() => writing.delete(key))
}
function fileOf(url: string, name: string) {
  const [, type, data] = /^data:([^;]+);base64,(.*)$/s.exec(url)!
  return new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, { type })
}
/** The path in Markdown. Nothing for an image from the web or from somewhere else on the computer. */
function local(src: string) {
  try {
    const path = decodeURIComponent(src).replace(/^\.\//, '')
    return /^(?:[a-z][a-z\d+.-]*:|[\\/])/i.test(path) ? undefined : path
  } catch {
    return
  }
}
export function taskImages(
  w: Work,
  { name }: Pick<Task, 'name'>,
  alt: string,
  drafts?: Drafts,
): Pick<Images, 'add' | 'show'> {
  return {
    add(file) {
      const end = Object.entries(imageTypes).find(([, type]) => type === file.type)?.[0]
      if (!end || !file.size || file.size > maxImageBytes) return
      const number = String(taskId(name)).padStart(3, '0')
      const src = `images/t-${number}-${crypto.randomUUID().slice(0, 8)}.${end}`
      drafts?.set(src, file)
      // Every picture from the clipboard is called image.png.
      const own = file.name.replace(/\.\w+$/, '').trim()
      return {
        src,
        alt: /^(image)?$/i.test(own) ? alt : own,
        kept: drafts ? Promise.resolve() : write(w.tasks, src, file),
      }
    },
    show(src) {
      const path = local(src)
      if (!path) return
      const file = drafts?.get(path) ?? samples.get(path)
      if (file) return dataUrl(file)
      return demo ? Promise.reject(Error(path)) : read(w.tasks, path)
    },
  }
}
/** The task is created now. What was taken out of it again is never written. */
export async function keepDrafts(w: Work, task: Task, drafts: Drafts) {
  for (const src of imagesIn(task)) {
    const file = drafts.get(src)
    if (!file) continue
    await write(w.tasks, src, file)
    drafts.delete(src)
  }
}
/** Queue only images still in the accepted step. The folder saves them before its Markdown. */
export function keepStepImages(place: Place, text: string, drafts: Drafts) {
  for (const src of imagesIn(text)) {
    const file = drafts.get(src)
    if (!file) continue
    if (demo) samples.set(src, file)
    else held.set(keyOf(place, src), file)
  }
}
export async function saveImages(place: Place, task: Task) {
  for (const src of imagesIn(task)) {
    const key = keyOf(place, src)
    const file = held.get(key)
    if (!file) continue
    // Somebody else can have put it back already, for example with Git.
    await write(place, src, file).catch(() => workFiles.image(place.id, src))
    held.delete(key)
  }
}
/** After all tasks are saved: an image that none of them shows any more is deleted. */
export async function clearAway(place: Place, src: string) {
  const name = /^images\/(t-\d+-[0-9a-f]{8}\.\w+)$/.exec(src)?.[1]
  if (demo || !name) return
  const key = keyOf(place, src)
  await writing.get(key)?.catch(() => undefined)
  const url = await workFiles.removeImage(place.id, place.path, name)
  if (url) held.set(key, fileOf(url, name))
}
/** The images of a task as files, for a client that cannot open the folder they are in. */
export async function imageFiles(w: Work, task: Task) {
  const files: File[] = []
  for (const src of imagesIn(task)) {
    const path = local(src)
    const url =
      path &&
      (await taskImages(w, task, '')
        .show(path)
        ?.catch(() => undefined))
    if (url) files.push(fileOf(url, path.split('/').pop()!))
  }
  return files
}
