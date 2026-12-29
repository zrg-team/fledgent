import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'

const file = 'engines/tools/tools.json'

/** The built-in servers as `engines/tools` needs them. The list itself is in `packages/contracts`. */
export async function toolList() {
  const { outputFiles } = await build({
    entryPoints: ['packages/contracts/builtins.ts'],
    bundle: true,
    format: 'esm',
    write: false,
  })
  const code = Buffer.from(outputFiles[0].contents).toString('base64')
  const { builtins } = await import('data:text/javascript;base64,' + code)
  const rows = builtins.map(({ name, tool, description, example }) =>
    JSON.stringify({ name, tool, description, example }),
  )
  return `[\n  ${rows.join(',\n  ')}\n]\n`
}
/** Writes the list again when it has changed, so that nobody has to remember it. */
export async function writeTools() {
  const list = await toolList()
  if (readFileSync(file, 'utf8') !== list) writeFileSync(file, list)
}
