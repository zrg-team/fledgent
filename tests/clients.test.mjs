// Every feature works with every client, and a new client is a few new files. So no shared code
// names one, and a made-up fourth client works without a change anywhere else.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'
import ts from 'typescript'
import { contractList } from '../scripts/contracts.mjs'
import { onlyWhere, partsOf, sources } from './code.mjs'
import { remove } from './program.mjs'

/** The page and what it shares, with these files of ours in place of those in the folder. */
async function load(contents, plugins = []) {
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: 'apps/ui/src', loader: 'tsx' },
    define: { 'navigator.languages': '["en"]' },
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    bundle: true,
    write: false,
    plugins,
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
}

/** Shared files that name a client all the same. */
const allowed = [
  ['packages/contracts/clients/index.ts', /./, 'the list for the page and all that is TypeScript'],
  ['packages/contracts/clients/get/index.ts', /./, 'the list of those that can be installed'],
  ['engines/clients/src/lib.rs', /./, 'the list for the programs'],
  ['packages/i18n/locales/*/index.ts', /^[./\w]+$/, 'a client can have a file with texts of its own'],
  ['packages/i18n/locales/*/freehand.ts', / 2\.1.* 0\.180.* 2\.6/, 'the versions that were checked'],
  ['packages/i18n/locales/*/errors.ts', /^codexMcp|codex mcp list/, 'only the file of Codex says it'],
  ['packages/i18n/locales/*/errors.ts', /^opencode|OpenCode/, 'only the file of OpenCode says it'],
  ['packages/i18n/locales/*/presetAbout.ts', /claude-code-docs|Claude Code/, 'a server about it'],
  ['packages/contracts/presets.ts', /claude-code-docs|Claude Code Docs|code\.claude\.com/, 'the same'],
  ['engines/meter/src/rates.rs', /^(claude-[\w-]+|gpt-[\w.-]+-codex)$/, 'names of models'],
  ['engines/skills/src/stack.rs', /^(Claude API|claude-api anthropic)$/, 'a library of a project'],
  ['engines/skills/src/topic.rs', /\bagents?\b.*\bmcp\b|^claude$/, 'words that a skill is about'],
  ['engines/app/src/service/learn.rs', /unwrap_or\(Client::Claude\)/, 'from before there was a choice'],
  ['scripts/landing-film/scenes.js', /^Codex$/, 'a film in which a project changes its client'],
  ['scripts/prepare-notes.mjs', /CLAUDE\\\.md\|AGENTS\\\.md/, 'words that a part of the notes is about'],
  ['engines/freehand/__main__.py', /^claude$/, 'sessions from before an update'],
  ...['*', 'src/*', 'src/runtime/*', 'test/*'].map((file) => [
    'apps/web/' + file,
    /opencode/i,
    'the browser version brings one client along, see docs/WEB.md',
  ]),
  ['apps/web/test/*', /^(Claude Code|Codex)$/, 'the others can only be used on the desktop'],
]
test('no shared code names a client', async () => {
  const { clients, clientFacts } = await load("export * from '@fledgent/contracts'")
  const big = (word) => word[0].toUpperCase() + word.slice(1)
  const names = clients.flatMap((c) => [
    `(?<![a-z])${c}(?![a-z])`,
    big(c),
    c.toUpperCase(),
    clientFacts[c].name,
  ])
  const named = new RegExp(names.join('|'))
  const found = []
  for (const file of sources(
    ['apps', 'packages', 'engines', 'scripts'],
    /\.(tsx?|m?js|rs|py|css|html)$/,
  )) {
    // The files of a client have its ID as their name, or are in a folder that has it.
    if (file.split(/[/.]/).some((name) => clients.includes(name))) continue
    for (const part of partsOf(file)) if (named.test(part.text)) found.push({ file, ...part })
  }
  onlyWhere(
    allowed,
    found,
    'Ask the file of the client what it can do, see "Clients" in CONTRIBUTING.md',
  )
})

/** All that a new client needs in TypeScript. */
const fourth = `import type { ClientFile } from './types'
export const fourth = {
  id: 'fourth',
  name: 'Fourth Agent',
  logo: 'M4 4h16v16H4z',
  color: { dark: '#7fb069', light: '#3f7a2c' },
  profile: '.fourth/agents/{name}.md',
  program: 'fourth',
  resume: '--continue',
} as const satisfies ClientFile
`
const folder = path.resolve('packages/contracts/clients')
const list = fs.readFileSync(path.join(folder, 'index.ts'), 'utf8')
/** Only in memory, so the folder stays as it is. */
const made = new Map([
  [path.join(folder, 'fourth.ts'), fourth],
  [
    path.join(folder, 'index.ts'),
    "import { fourth } from './fourth'\n" + list.replace(/(const files = \[[^\]]+)\]/, '$1, fourth]'),
  ],
])
const added = {
  name: 'fourth',
  setup({ onResolve, onLoad }) {
    onResolve({ filter: /^\.\/fourth$/ }, () => ({ path: path.join(folder, 'fourth.ts') }))
    onLoad({ filter: /[\\/]clients[\\/](index|fourth)\.ts$/ }, ({ path: file }) => {
      const contents = made.get(file)
      return contents === undefined ? undefined : { contents, loader: 'ts' }
    })
  },
}

test('a fourth client is no type error anywhere', () => {
  const { options, fileNames } = ts.getParsedCommandLineOfConfigFile(
    'tsconfig.json',
    { noEmit: true },
    ts.sys,
  )
  const host = ts.createCompilerHost(options)
  const { readFile, fileExists } = host
  const own = (file) => made.get(path.resolve(file))
  host.readFile = (file) => own(file) ?? readFile(file)
  host.fileExists = (file) => own(file) !== undefined || fileExists(file)
  const problems = ts.getPreEmitDiagnostics(ts.createProgram(fileNames, options, host))
  assert.equal(ts.formatDiagnostics(problems, host), '')
})

test('the page shows a fourth client with its name, logo and color', async (t) => {
  const page = await load(
    `
      import { renderToStaticMarkup } from 'react-dom/server.edge'
      import { ClientChoice } from './components/ClientChoice'
      import { ChooseClient } from './features/terminals/ChooseClient'
      import { findApps } from './features/apps/find'
      import { SyncArt } from './features/setup/PowerArt'
      import { firstTexts, I18nProvider } from './i18n/I18nProvider'
      import { colorClients } from './theme/clients'
      import { clients, each } from '@fledgent/contracts'
      import { createTranslator } from '@fledgent/i18n'
      export { firstTexts, colorClients }
      export const choice = () =>
        renderToStaticMarkup(<I18nProvider><ClientChoice label="" choose={() => {}} /></I18nProvider>)
      export function launch(many) {
        const a = { profiles: each(() => ({ state: 'ready' })), available: each(c => many || c !== 'fourth') }
        return renderToStaticMarkup(<I18nProvider>
          <ChooseClient a={a} chosen={many ? 'fourth' : clients[0]} choose={() => {}} />
        </I18nProvider>)
      }
      export const sharing = () => renderToStaticMarkup(<SyncArt clients={clients} />)
      export const found = (words) => findApps(words, createTranslator('en'))
    `,
    [added],
  )
  await page.firstTexts()
  assert.match(page.choice(), /<path d="M4 4h16v16H4z"><\/path><\/svg><\/span>Fourth Agent<\/button>/)
  assert.match(page.sharing(), /<path d="M4 4h16v16H4z">/)
  const launch = page.launch(true)
  assert.match(launch, /aria-haspopup="menu"/)
  assert.match(launch, /Fourth Agent/)
  assert.match(launch, /<path d="M4 4h16v16H4z"/)
  assert.doesNotMatch(launch, /class="seg startClients"/)
  assert.match(page.launch(false), /class="seg startClients"/)
  const style = {}
  globalThis.document = { createElement: () => style, head: { append() {} } }
  t.after(() => delete globalThis.document)
  page.colorClients()
  assert.match(style.textContent, /\[data-client='fourth'\]\{[^}]*#7fb069[^}]*#3f7a2c/)
  // It is also in the texts that name all clients.
  assert.equal(page.found('fourth agent').apps[0].id, 'mcp-server')
})

test('the programs hear of a fourth client', async () => {
  const { clients, texts } = JSON.parse(await contractList([added]))
  assert.deepEqual(clients.fourth, {
    name: 'Fourth Agent',
    guides: [],
    bash: 'bash',
    off: { tools: {}, strict: {} },
  })
  assert.deepEqual(texts.en.fourth, {})
})

/** The least that a client has to say in `engines/app`. The other programs need nothing. */
const inApp = `use super::{
    question::{Asking, Question},
    start::{Made, Making},
    Own,
};
use crate::{fault::Res, home::World};

pub struct Fourth;
impl Own for Fourth {
    fn home(&self, world: &World) -> String {
        world.folder("FOURTH_HOME", ".fourth")
    }
    fn profile(&self, name: &str) -> (String, String) {
        (format!(".fourth/agents/{name}.md"), format!("name: {name}"))
    }
    fn start(&self, s: &mut Making) -> Res<Made> {
        Ok((vec![s.instructions.clone()], s.going.task.clone()))
    }
    fn ask(&self, q: Question) -> Res<Asking> {
        Ok(q.with(&["run"]))
    }
}
`
// The compiler needs some minutes the first time, so this runs only when somebody asks for it.
const why = !process.env.FLEDGENT_TEST_RUST && 'needs FLEDGENT_TEST_RUST=1 and some minutes'
test('the programs compile with a fourth client', { skip: why }, (t) => {
  // Always the same folder, so that the compiler has the libraries from the last time.
  const copy = path.resolve('node_modules/.cache/fourth')
  t.after(() => remove(copy))
  remove(copy)
  const ours = (file) => !/^(target|__pycache__)$/.test(path.basename(file))
  fs.cpSync('engines', copy, { recursive: true, filter: ours })
  const list = path.join(copy, 'clients/src/lib.rs')
  const line = '    Fourth fourth "Fourth Agent",\n'
  fs.writeFileSync(
    list,
    fs.readFileSync(list, 'utf8').replace(/^clients! \{[^}]+/m, (all) => all + line),
  )
  const has = (name) => fs.existsSync(path.join(copy, name, 'src/clients/mod.rs'))
  const programs = fs.readdirSync(copy).filter(has)
  assert.ok(programs.includes('app') && programs.length > 5)
  for (const name of programs) {
    const file = path.join(copy, name, 'src/clients/fourth.rs')
    fs.writeFileSync(
      file,
      name === 'app' ? inApp : 'pub struct Fourth;\nimpl super::Own for Fourth {}\n',
    )
  }
  for (const name of programs) {
    const place = [
      '--manifest-path',
      path.join(copy, name, 'Cargo.toml'),
      '--target-dir',
      'engines/scan/target',
    ]
    const { status, stderr } = spawnSync('cargo', ['check', '--locked', ...place], { encoding: 'utf8' })
    assert.equal(status, 0, `${name}\n${stderr}`)
  }
})
