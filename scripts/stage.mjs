import { existsSync, mkdirSync, rmSync, utimesSync } from 'node:fs'
import { dress } from './dress.mjs'
import { placeAll } from './parts.mjs'
import { place } from './place.mjs'
import { sign } from './sign.mjs'
const dir = 'apps/desktop/src-tauri/runtime/'
mkdirSync(dir, { recursive: true })
// Tauri tells Cargo to watch this folder. Without it, Cargo compiles the window on every start.
mkdirSync('apps/desktop/src-tauri/capabilities', { recursive: true })
const exe = process.platform === 'win32' ? '.exe' : ''
const programs = [
  'app',
  'scan',
  'meter',
  'skills',
  'live',
  'term',
  'wait',
  'tray',
  'disk',
  'memory',
  'tools',
  'find',
].map((name) => 'fledgent-' + name + exe)
const files = ['NOTICES.txt', 'model.js', 'engine.pyz', 'freehand.pyz', ...programs]
// During development the window takes the programs from `dist`, so a change there needs no new
// window. Tauri still wants at least one file here.
const dev = process.argv.includes('--dev')
let changed = false
for (const file of dev ? files.slice(0, 1) : files) if (place('dist/' + file, dir + file)) changed = true
if (!dev)
  for (const part of ['python', 'bash'])
    if (existsSync('dist/' + part) && placeAll('dist/' + part, dir + part)) changed = true
// They were part of the app until it was written in Rust. A session that began before that can
// still need them in development.
if (!dev)
  for (const file of ['builtin.mjs', 'cli.mjs', 'sidecar.mjs', 'node' + exe])
    rmSync(dir + file, { force: true })
if (!dev) {
  dress(dir)
  sign(dir)
}
// A copy can keep an old date, but Tauri only builds again for a newer one.
if (changed) utimesSync(dir, new Date(), new Date())
