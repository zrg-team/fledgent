import { build } from 'esbuild'
import './engine.mjs'
import { copyFileSync, mkdirSync, writeFileSync, readFileSync, utimesSync } from 'node:fs'
import { buildBash } from './bash.mjs'
import { writeContracts } from './contracts.mjs'
import { notices as rustNotices } from './notices.mjs'
import { placeAll } from './parts.mjs'
import { place } from './place.mjs'
import { buildRust } from './rust.mjs'
import { writeTools } from './tools.mjs'
import { buildUi } from './ui.mjs'
import { syncVersions } from './version.mjs'
syncVersions()
mkdirSync('dist/ui', { recursive: true })
const bash = await buildBash()
if (bash) placeAll(bash, 'dist/bash')
await writeTools()
await writeContracts()
const engines = [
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
]
const program = (name) => 'dist/fledgent-' + name + (process.platform === 'win32' ? '.exe' : '')
// An open window starts its programs again when the app has a new date, and it needs all of them from
// the same build. So everything is built first, and that date is set when the last one is in place.
const changed = engines
  .map((name) => [buildRust(name), program(name)])
  .filter(([from, to]) => place(from, to))
if (changed.length) utimesSync(program('app'), new Date(), new Date())
const modules = Object.keys(JSON.parse(readFileSync('package-lock.json', 'utf8')).packages)
const editor = modules
  .filter((name) => /^node_modules\/(@(codemirror|lezer|marijn|tanstack)\/|prosemirror-)/.test(name))
  .map((name) => name.slice('node_modules/'.length))
const licenseNames = {
  '@tauri-apps/api': 'LICENSE_MIT',
  'punycode.js': 'LICENSE-MIT.txt',
  'uc.micro': 'LICENSE.txt',
}
const notices = [
  ...editor,
  'croner',
  'markdown-it',
  'entities',
  'linkify-it',
  'mdurl',
  'punycode.js',
  'uc.micro',
  'orderedmap',
  'rope-sequence',
  'crelt',
  'style-mod',
  'w3c-keyname',
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'yaml',
  'zod',
  '@tauri-apps/api',
  '@xterm/xterm',
  '@xterm/addon-fit',
  '@xterm/addon-unicode11',
  '@xterm/addon-web-links',
  '@xterm/addon-webgl',
  'three',
].map(
  (pkg) =>
    pkg + '\n' + readFileSync('node_modules/' + pkg + '/' + (licenseNames[pkg] || 'LICENSE'), 'utf8'),
)
const marks = readFileSync('apps/ui/src/features/setup/next.ts', 'utf8').match(/\/\*[\s\S]*?\*\//)?.[0]
if (!marks?.includes('MIT License')) throw new Error('The license of the marks is missing in next.ts')
const inter = readFileSync('apps/ui/src/styles/fonts.css', 'utf8').match(/\/\* Inter,[\s\S]*?\*\//)?.[0]
const brought = ['python', ...(bash ? ['bash'] : [])].map((name) =>
  readFileSync(`engines/${name}/NOTICE.md`, 'utf8').trim(),
)
writeFileSync(
  'dist/NOTICES.txt',
  [...notices, inter, marks, ...rustNotices(engines), ...brought].join('\n\n'),
)
// npm wants a script for the command `fledgent`. It only starts the program beside it.
copyFileSync('scripts/cli.mjs', 'dist/cli.mjs')
await buildUi()
// The view of 3D files is large, and only a page that shows one loads it.
await build({
  entryPoints: ['packages/viewer/index.ts'],
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'iife',
  target: ['chrome110', 'safari16', 'firefox110'],
  outfile: 'dist/model.js',
  legalComments: 'inline',
})
