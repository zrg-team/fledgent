import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { build } from 'esbuild'
import { toolList } from '../scripts/tools.mjs'
import { remove } from './program.mjs'

async function load(entry) {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
}
const { LocalSpec, builtins, presetOf, presets, presetSpec } = await load('packages/contracts/index.ts')
const { presetAbout } = await load('packages/i18n/locales/en/presetAbout.ts')

test('every listed server can be saved as it is, and its version is fixed', () => {
  const names = [...builtins.map((b) => b.name), ...presets.map((p) => p.id)]
  assert.equal(new Set(names).size, names.length)
  assert.equal(new Set(presets.map((p) => p.title)).size, presets.length)
  assert.deepEqual(presets.map((p) => p.id).sort(), Object.keys(presetAbout).sort())
  for (const p of presets) {
    const spec = presetSpec(p, '/notes')
    assert.deepEqual(LocalSpec.parse(spec), spec, p.id)
    if ('url' in p) {
      assert.match(p.url, /^https:\/\//, p.id)
      continue
    }
    assert.ok(p.license, p.id)
    assert.ok(
      p.args.some((x) => x.startsWith(p.pkg) && /(@|==)\d+(\.\d+)+\w*$/.test(x)),
      p.id + ' has no fixed version',
    )
    assert.equal(spec.args.at(-1) === '/notes', !!p.folder, p.id)
  }
})

test('a listed server is recognized whatever its version, and a similar name is not', () => {
  for (const p of presets) assert.equal(presetOf(presetSpec(p, '/notes'))?.id, p.id)
  const id = (command, ...args) => presetOf({ command, args })?.id
  assert.equal(id('npx', '-y', '@colbymchenry/codegraph', 'serve'), 'codegraph')
  assert.equal(id('uvx', 'code-review-graph==1.0', 'serve'), 'code-review-graph')
  assert.equal(id('uvx', '--from', 'semble[mcp]', 'semble'), 'semble')
  assert.equal(id('npx', '-y', '@colbymchenry/codegraph-extra'), undefined)
  assert.equal(id('node', 'server.js'), undefined)
  assert.equal(presetOf({ url: 'https://mcp.context7.com.example.org/mcp' }), undefined)
})

const tools = path.resolve('dist/fledgent-tools' + (process.platform === 'win32' ? '.exe' : ''))
const ask = (method, params) => JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) + '\n'

test('the program knows every built-in server, and sessions from before an update reach it', async () => {
  assert.equal(fs.readFileSync('engines/tools/tools.json', 'utf8'), await toolList())
  for (const { name, tool, description, example } of builtins) {
    const { stdout } = spawnSync(tools, ['_builtin', name], {
      encoding: 'utf8',
      input: ask('initialize') + ask('tools/list'),
    })
    const [hello, list] = stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).result)
    assert.equal(hello.serverInfo.name, name)
    const [own] = list.tools
    assert.deepEqual([own.name, own.description], [tool, description])
    assert.deepEqual(own.inputSchema.required, Object.keys(example))
  }
  // The command of npm, and what a session from before an update still calls.
  const old = spawnSync(process.execPath, ['dist/cli.mjs', '_builtin', 'repo-uuid'], {
    encoding: 'utf8',
    input: ask('ping'),
  })
  assert.deepEqual(JSON.parse(old.stdout), { jsonrpc: '2.0', id: 1, result: {} })
  assert.equal(spawnSync(tools, ['_builtin', 'repo-none']).status, 1)
})

/** Calls one built-in server in a folder with these files. */
function project(t, files) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'mcp tools ')))
  t.after(() => remove(root))
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), text)
  }
  return (server, args = {}) => {
    const { name, tool } = builtins.find((b) => b.name === server)
    const child = spawnSync(tools, ['_builtin', name], {
      cwd: root,
      encoding: 'utf8',
      input:
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: tool, arguments: args },
        }) + '\n',
    })
    const { result, error } = JSON.parse(child.stdout)
    if (error || result.isError) return { failed: error?.message ?? result.content[0].text }
    const text = result.content[0].text
    try {
      return JSON.parse(text)
    } catch {
      return text
    }
  }
}

test('graph tools follow imports in TypeScript and Python', (t) => {
  const call = project(t, {
    'src/base.ts': 'export const base = 1\n',
    'src/mid.ts': "import { base } from './base'\nexport const mid = base + 1\n",
    'src/top.ts': "import { mid } from './mid.js'\nimport fs from 'node:fs'\nconsole.log(mid, fs)\n",
    'ring/a.ts': "import './b'\n",
    'ring/b.ts': "export * from './a'\n",
    'app/__init__.py': '',
    'app/store.py': 'def save(row):\n    return row\n',
    'app/main.py': 'from .store import save\n\ndef run():\n    save(1)\n',
  })
  const base = call('repo-dependents', { path: 'src/base.ts' })
  assert.deepEqual(base.direct, ['src/mid.ts'])
  assert.deepEqual(base.indirect, [{ file: 'src/top.ts', steps: 2 }])
  assert.deepEqual(call('repo-dependents', { path: 'app/store.py' }).direct, ['app/main.py'])
  const { groups, cycles } = call('repo-cycles')
  assert.equal(groups, 1)
  assert.deepEqual([...new Set(cycles[0].example)].sort(), ['ring/a.ts', 'ring/b.ts'])
  assert.equal(call('repo-graph').files, 8)
  const { uses } = call('repo-uses', { symbol: 'save' })
  assert.deepEqual(uses.map((u) => [u.file, u.line, !!u.definition]).sort(), [
    ['app/main.py', 1, false],
    ['app/main.py', 4, false],
    ['app/store.py', 1, true],
  ])
  assert.ok(call('repo-dependents', { path: '../outside.ts' }).failed)
})

test('token tools give a part of a file or a log instead of all of it', (t) => {
  const lines = Array.from({ length: 400 }, (_, i) => `2026-12-28T10:00:${i % 60}Z GET /items/${i} 200`)
  lines.splice(200, 0, 'ERROR database is locked')
  const call = project(t, {
    'big.ts':
      Array.from({ length: 200 }, (_, i) => `const filler${i} = ${i}`).join('\n') +
      '\nexport function wanted(a: number) {\n  if (a) {\n    return 1\n  }\n  return 2\n}\nexport const last = 0\n',
    'tool.py':
      'class Box:\n    def open(self):\n        return 1\n\n    def shut(self):\n        return 2\n',
    'app.log': lines.join('\n'),
  })
  const [found] = call('repo-symbol', { path: 'big.ts', symbol: 'wanted' })
  assert.equal(found.source.split('\n').length, 6)
  assert.ok(found.source.endsWith('return 2\n}'))
  const [method] = call('repo-symbol', { path: 'tool.py', symbol: 'open' })
  assert.match(method.source, /return 1/)
  assert.doesNotMatch(method.source, /shut/)
  const outline = call('repo-outline', { path: 'tool.py' }).outline.join('\n')
  assert.match(outline, /class Box[\s\S]*def open[\s\S]*def shut/)
  assert.doesNotMatch(outline, /return/)
  const log = JSON.stringify(call('repo-condense', { path: 'app.log' }))
  assert.match(log, /database is locked/)
  assert.ok(log.length < lines.join('\n').length / 5, log)
})

test('knowledge tools find and read one section of the documents', (t) => {
  const call = project(t, {
    'docs/guide.md':
      '# Guide\n\nHello.\n\n## Reset a password\n\nOpen the settings and choose Reset.\n\n### On a phone\n\nTap your picture.\n\n## Billing\n\nInvoices arrive monthly.\n',
    'docs/other.md': '# Other\n\nNothing about it here.\n',
  })
  const [best] = call('repo-knowledge', { query: 'how to reset password' })
  assert.match(best.source, /docs\/guide\.md/)
  assert.match(best.headings, /Reset a password/)
  const section = call('repo-section', { path: 'docs/guide.md', heading: 'reset a password' })
  assert.match(section.text, /choose Reset/)
  assert.match(section.text, /Tap your picture/)
  assert.doesNotMatch(section.text, /Invoices/)
  assert.match(JSON.stringify(call('repo-contents')), /On a phone/)
})
