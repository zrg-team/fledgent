import { buildBrowser } from '../../scripts/ui.mjs'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { packageGuest } from './guest.mjs'

const outdir = 'trial/web/site'
mkdirSync(outdir, { recursive: true })
const manifest = outdir + '/guest.json'
if (!process.argv.includes('--ui-only')) {
  const guest = await packageGuest(outdir)
  writeFileSync(manifest, JSON.stringify(guest))
}
const wisp = process.env.FLEDGENT_WISP || ''
if (wisp && !/^wss:\/\//.test(wisp) && !/^ws:\/\/(127\.0\.0\.1|localhost):\d+\//.test(wisp))
  throw Error('Use a trusted wss:// endpoint or local ws://127.0.0.1:port/')
copyFileSync('node_modules/unkernel/dist/unkernel.wasm', outdir + '/unkernel.wasm')
mkdirSync(outdir + '/unkernel', { recursive: true })
for (const file of ['LICENSE', 'LICENSE-MIT', 'THIRD-PARTY.md'])
  copyFileSync('node_modules/unkernel/' + file, outdir + '/unkernel/' + file)
await buildBrowser(outdir, {
  entryPoints: { app: 'apps/web/src/entry.ts', probe: 'apps/web/src/disk/probe.ts' },
  define: { WEB_WISP: JSON.stringify(wisp) },
})
copyFileSync('apps/web/index.html', outdir + '/index.html')
