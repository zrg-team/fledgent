import { copyFileSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'

export function same(a, b) {
  const [x, y] = [a, b].map((file) => statSync(file, { throwIfNoEntry: false }))
  return !!x && x.size === y?.size && readFileSync(a).equals(readFileSync(b))
}
/**
 * Copies a program over one that can be running. Windows refuses to overwrite such a file but
 * lets it be renamed, so the old one steps aside and is deleted by a later build. Returns
 * whether the program was different.
 */
export function place(from, to) {
  const dir = path.dirname(to),
    name = path.basename(to)
  for (const file of readdirSync(dir))
    if (file.startsWith(name) && file.endsWith('.old'))
      try {
        rmSync(path.join(dir, file))
      } catch {}
  if (same(from, to)) return false
  try {
    copyFileSync(from, to)
  } catch (e) {
    if (!['EBUSY', 'EPERM', 'EACCES', 'ETXTBSY'].includes(e.code)) throw e
    renameSync(to, `${to}.${Date.now()}.old`)
    copyFileSync(from, to)
  }
  return true
}
