import { build } from 'esbuild'

/** Code of the page as a module that a test can use. `contents` says what of it, from `apps/ui/src`. */
export async function bundle(contents) {
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: 'apps/ui/src', loader: 'ts' },
    ...{ bundle: true, format: 'esm', platform: 'node', write: false },
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
}
