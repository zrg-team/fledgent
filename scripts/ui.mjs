import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * The page keeps answers of the app for its next start. Those of another version can look different, so
 * they are only used while everything that says how answers look is the same.
 */
function answers() {
  const sum = createHash('sha256')
  for (const file of readdirSync('packages/contracts', { recursive: true }).sort())
    if (file.endsWith('.ts') && !file.includes('node_modules'))
      sum.update(file).update(readFileSync(path.join('packages/contracts', file)))
  return sum.digest('hex').slice(0, 16)
}
const common = {
  entryPoints: { app: 'apps/ui/src/main.tsx' },
  bundle: true,
  // Readable code for measuring. It still has to be the fast version of React.
  minify: !process.env.PLAIN,
  define: {
    'process.env.NODE_ENV': '"production"',
    answersForm: JSON.stringify(answers()),
  },
  platform: 'browser',
  target: ['chrome110', 'safari16', 'firefox110'],
  legalComments: 'inline',
}
// Keep the standalone preview and the local app on the same icon without an extra request.
const favicon = readFileSync('docs/assets/logo.svg', 'base64')
const page = (demo, head, body) =>
  `<!doctype html><html lang="en" data-demo="${demo}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fledgent</title><link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${favicon}">${head}</head><body><div id="root"></div>${body}</body></html>`

// Both browser entry points share the contract version, split chunks and stale asset cleanup.
export async function buildBrowser(ui, { entryPoints = common.entryPoints, define } = {}) {
  const { metafile } = await build({
    ...common,
    entryPoints,
    define: { ...common.define, ...define },
    format: 'esm',
    splitting: true,
    metafile: true,
    outdir: ui,
    chunkNames: 'parts/[name]-[hash]',
  })
  const made = Object.fromEntries(
    Object.entries(metafile.outputs).map(([file, x]) => [path.posix.relative(ui, file), x]),
  )
  // Parts of earlier builds have other names.
  if (existsSync(`${ui}/parts`))
    for (const name of readdirSync(`${ui}/parts`))
      if (!made[`parts/${name}`]) rmSync(`${ui}/parts/${name}`)
  return made
}

/**
 * The page. It starts with `app.js`, and large parts that are not needed for the first picture are
 * files of their own in `parts`. The preview is one single file that works without a server.
 */
export async function buildUi(out = 'dist') {
  const ui = `${out}/ui`
  const made = await buildBrowser(ui)
  // The browser would only learn from the first file which others it needs at once.
  const first = made['app.js'].imports.filter((x) => x.kind === 'import-statement')
  const links = first.map((x) => `<link rel="modulepreload" href="${path.posix.relative(ui, x.path)}">`)
  const style = '<link rel="stylesheet" href="app.css">'
  const start = '<script type="module" src="app.js"></script>'
  writeFileSync(`${ui}/index.html`, page('no', links.join('') + style + start, ''))
  writeFileSync(`${out}/preview.html`, await buildPreview(ui))
  return made
}

/** A fresh, self-contained demo for screenshots. It can be built entirely in memory. */
export async function buildPreview(ui = 'dist/ui') {
  const whole = await build({ ...common, format: 'iife', write: false, outdir: ui })
  const code = whole.outputFiles.find((f) => f.path.endsWith('.js')).text
  const css = whole.outputFiles.find((f) => f.path.endsWith('.css')).text
  return page(
    'yes',
    `<style>${css}</style>`,
    `<script>${code.replace(/<\/script/gi, '<\\/script')}</script>`,
  )
}
