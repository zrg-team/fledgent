import { build } from 'esbuild'
import { buildBrowser } from '../../scripts/ui.mjs'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { packageGuest } from './guest.mjs'

const outdir = 'trial/web/site'
mkdirSync(outdir, { recursive: true })
const manifest = outdir + '/guest.json'
if (!process.argv.includes('--ui-only')) {
  const guest = await packageGuest(outdir)
  writeFileSync(manifest, JSON.stringify(guest))
}
const wisp = process.env.FLEDGENT_WISP || ''
if (wisp) {
  const url = new URL(wisp)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    (url.protocol !== 'wss:' && !(local && url.protocol === 'ws:')) ||
    url.username ||
    url.password ||
    /[?#]/.test(url.href)
  )
    throw Error('Use a trusted wss:// or local ws:// URL without credentials, query or fragment.')
}
copyFileSync('node_modules/unkernel/dist/unkernel.wasm', outdir + '/unkernel.wasm')
mkdirSync(outdir + '/unkernel', { recursive: true })
for (const file of ['LICENSE', 'LICENSE-MIT', 'THIRD-PARTY.md'])
  copyFileSync('node_modules/unkernel/' + file, outdir + '/unkernel/' + file)
// Optional loopback helper for users on static hosting. No npm install on their computer.
const notices = ['@mercuryworkshop/wisp-js', 'ipaddr.js', 'ws'].map(
  (name) => name + '\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'),
)
await build({
  entryPoints: ['apps/web/local-relay.mjs'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: outdir + '/fledgent-relay.cjs',
  external: ['bufferutil', 'utf-8-validate'],
  define: { 'process.env.WS_NO_BUFFER_UTIL': '"1"', 'process.env.WS_NO_UTF_8_VALIDATE': '"1"' },
  banner: { js: '/*\n' + notices.join('\n') + '\n*/' },
})
await buildBrowser(outdir, {
  entryPoints: { app: 'apps/web/src/entry.ts', probe: 'apps/web/src/disk/probe.ts' },
  define: { WEB_WISP: JSON.stringify(wisp) },
})
// Show the same Bit as the rest of the app without another startup request.
const art = (name) =>
  'data:image/svg+xml;base64,' + readFileSync('docs/assets/' + name + '.svg', 'base64')
const page = readFileSync('apps/web/index.html', 'utf8')
  .replace('./bit.svg', art('bit/working'))
  .replace('./logo.svg', art('logo'))
writeFileSync(outdir + '/index.html', page)
