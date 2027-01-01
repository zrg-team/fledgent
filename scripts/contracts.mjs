import { build } from 'esbuild'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const file = 'engines/app/contracts.json'
const source = `
export * as contracts from './packages/contracts/index.ts'
export { getFacts } from './packages/contracts/clients/get/index.ts'
export { catalogs } from './packages/i18n/catalogs.ts'
`
async function load(plugins) {
  const { outputFiles } = await build({
    plugins,
    stdin: { contents: source, resolveDir: '.', loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
  })
  const code = Buffer.from(outputFiles[0].contents).toString('base64')
  return import('data:text/javascript;base64,' + code)
}

/** Rules that are code. engines/app/src/schema.rs has each of them again, by its name. */
const written = (c) => {
  const spec = Object.fromEntries(c.LocalSpec.options.map((o) => [o.shape.transport.value, o.shape]))
  const start = c.TerminalAsk.options.find((o) => o.shape.op.value === 'terminalStart')
  return new Map([
    [spec.stdio.name, 'serverName'],
    [spec.http.url, 'serverAddress'],
    [c.Passcode, 'passcode'],
    [c.marketId, 'marketId'],
    [c.Documents.shape.every, 'readingTime'],
    [start.shape.files.unwrap(), 'filesSize'],
  ])
}

/** The checks of zod as data: a list in which each row names others by their place. */
function schemas(c) {
  const rows = [],
    known = new Map(),
    rules = written(c)
  function add(schema) {
    if (known.has(schema)) return known.get(schema)
    const row = read(schema)
    rows.push(row)
    known.set(schema, rows.length - 1)
    return rows.length - 1
  }
  function read(schema) {
    const d = schema._def
    switch (d.typeName) {
      case 'ZodString':
        return {
          text: d.checks.map(({ kind, value, regex }) => {
            if (kind === 'regex') return ['match', regex.source, regex.flags]
            if (!['trim', 'min', 'max'].includes(kind)) throw Error('Unknown check: ' + kind)
            return value === undefined ? [kind] : [kind, value]
          }),
        }
      case 'ZodNumber':
        return {
          number: d.checks
            .filter((x) => x.kind !== 'finite')
            .map(({ kind, value, inclusive }) => {
              if (kind !== 'int' && !inclusive) throw Error('Unknown limit of a number')
              return kind === 'int' ? [kind] : [kind, value]
            }),
        }
      case 'ZodBoolean':
        return { flag: true }
      case 'ZodLiteral':
        return { one: [d.value] }
      case 'ZodEnum':
        return { one: d.values }
      case 'ZodOptional':
        return { optional: add(d.innerType) }
      case 'ZodNullable':
        return { nullable: add(d.innerType) }
      case 'ZodDefault':
        return { default: add(d.innerType), value: d.defaultValue() }
      case 'ZodArray':
        return { list: add(d.type), min: d.minLength?.value, max: d.maxLength?.value }
      case 'ZodRecord':
        return { record: add(d.valueType), key: add(d.keyType) }
      case 'ZodUnion':
        return { any: d.options.map(add) }
      case 'ZodDiscriminatedUnion':
        return {
          by: d.discriminator,
          of: Object.fromEntries([...d.optionsMap].map(([name, x]) => [name, add(x)])),
        }
      case 'ZodObject':
        return {
          fields: Object.entries(d.shape()).map(([name, x]) => [name, add(x)]),
          strict: d.unknownKeys === 'strict',
        }
      case 'ZodEffects': {
        const rule = rules.get(schema)
        if (!rule || d.effect.type !== 'refinement') throw Error('A rule without a name in Rust')
        return { rule, of: add(d.schema) }
      }
      default:
        throw Error('Unknown kind of check: ' + d.typeName)
    }
  }
  const names = Object.fromEntries(
    Object.entries(c)
      .filter(([, x]) => x?._def?.typeName)
      .map(([name, x]) => [name, add(x)]),
  )
  return { names, rows }
}

/** What the command line shows in one language, by the same names as in the interface. */
function texts({ meta, messages }, clients) {
  const { errors, command, drive, terminals, preview, appText } = messages
  const parts = new Intl.NumberFormat(meta.tag).formatToParts(1234567.5)
  const mark = (type) => parts.find((x) => x.type === type).value
  const ofApps = Object.entries(appText).filter(([name]) => /_(name|line|try\d)$/.test(name))
  return {
    marks: [mark('group'), mark('decimal')],
    errors,
    command,
    drive,
    terminals: { bash: terminals.bash },
    map: { zoomIn: messages.map.zoomIn, zoomOut: messages.map.zoomOut, fit: messages.map.fit },
    preview: {
      gallery: preview.gallery,
      previous: preview.previous,
      next: preview.next,
      modelEmpty: preview.modelEmpty,
      modelUnreadable: preview.modelUnreadable,
    },
    appText: Object.fromEntries(ofApps),
    // What only this client has to say about something.
    ...Object.fromEntries(clients.map((x) => [x, { tests: messages[x]?.tests }])),
  }
}

const lines = (name, rows) => `"${name}": [\n${rows.map((x) => JSON.stringify(x)).join(',\n')}\n]`
/**
 * What `engines/app` has to know from `packages/contracts` and the catalogs of texts. With plugins of
 * esbuild a test can change them.
 */
export async function contractList(plugins = []) {
  const { contracts: c, getFacts, catalogs } = await load(plugins)
  const { names, rows } = schemas(c)
  const inEach = Object.entries(catalogs).map(([locale, x]) => [locale, texts(x, c.clients)])
  const values = {
    names,
    clients: c.each((x) => {
      const { name, guide, freehand, readsSkills, run } = c.clientFacts[x],
        from = getFacts[x],
        // The rest is only shown by the page.
        get = from && {
          install: from.install,
          bash: from.bash,
          quiet: from.quiet,
          folder: from.folder,
          services: from.services.map(({ id, login }) => ({ id, login })),
          check: from.check,
        }
      const options = run && { efforts: run.efforts, provider: run.provider }
      return { name, guides: guide.names, bash: freehand.bash, readsSkills, off: freehand.off, options, get }
    }),
    texts: Object.fromEntries(inEach),
    presetAbout: catalogs.en.messages.presetAbout,
    documentTypes: c.documentTypes,
    modelEnds: c.modelEnds,
    reviewScript: c.reviewScript,
    limits: Object.fromEntries(Object.entries(c).filter(([, x]) => typeof x === 'number')),
  }
  return `{\n${[
    ...Object.entries(values).map(([k, v]) => `"${k}": ${JSON.stringify(v)}`),
    lines('schemas', rows),
    lines(
      'builtins',
      c.builtins.map(({ name, tool, description }) => ({ name, tool, description })),
    ),
    `"shops": ${JSON.stringify(c.shops)}`,
    lines('presets', c.presets),
    lines('apps', c.apps),
    lines(
      'programs',
      Object.entries(c.programs).map(([id, x]) => ({ id, ...x })),
    ),
  ].join(',\n')}\n}\n`
}
/** Writes the file again when something in it has changed, so that nobody has to remember it. */
export async function writeContracts() {
  const text = await contractList()
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text)
}
