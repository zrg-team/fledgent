import { execFileSync } from 'node:child_process'
import { closeSync, openSync, readSync } from 'node:fs'
import path from 'node:path'
import { BUNDLE } from './dress.mjs'
import { files } from './parts.mjs'

/** The kinds of programs and libraries on a Mac: for one CPU, and for several in one file. */
const KINDS = ['cffaedfe', 'cafebabe']
function kind(file) {
  const start = Buffer.alloc(4),
    f = openSync(file)
  readSync(f, start)
  closeSync(f)
  return start.toString('hex')
}
/**
 * Signs what lies beside the window. Apple only accepts an app when every program in it has the
 * signature of the same developer, and Tauri leaves out the ones that are resources.
 */
export function sign(dir) {
  const who = process.env.APPLE_SIGNING_IDENTITY
  if (process.platform !== 'darwin' || !who) return
  const all = files(dir).filter((file) => KINDS.includes(kind(`${dir}/${file}`)))
  // The libraries come first: the signature of a program has to be the last one.
  const later = (file) => (/\.(so|dylib)$/.test(file) ? 0 : 1)
  all.sort((a, b) => later(a) - later(b))
  const how = ['--force', '--options', 'runtime', '--timestamp', '--sign', who]
  // The program in the bundle is signed together with it, see `dress.mjs`.
  const places = [...all.filter((file) => !file.startsWith(BUNDLE)), BUNDLE]
  execFileSync('codesign', [...how, ...places.map((file) => path.resolve(dir, file))], {
    stdio: 'inherit',
  })
  console.log(`Signed ${all.length} programs and libraries.`)
}
