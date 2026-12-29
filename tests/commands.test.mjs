import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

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
const { callCommand, toolsCommand, nativeName, bashTool, sampleArgs, commandLine } = await load(
  'apps/ui/src/lib/commands.ts',
)
const { clientFacts } = await load('packages/contracts/clients/index.ts')
const { countTools } = await load('apps/ui/src/features/freehand/counts.ts')

test('MCP tools become commands that are safe to paste', () => {
  assert.equal(
    callCommand('github', 'search_issues', { query: 'bug' }),
    'freehand mcp call github search_issues \'{"query":"bug"}\'',
  )
  assert.equal(
    callCommand('my docs', "a'b", { q: "it's; rm" }),
    "freehand mcp call 'my docs' 'a'\\''b' '{\"q\":\"it'\\''s; rm\"}'",
  )
  assert.equal(toolsCommand('claude.user.repo'), 'freehand mcp tools claude.user.repo')
  const args = [
    ['q', 'string', true],
    ['limit', 'integer', true],
    ['tags', 'array', true],
    ['skip', 'boolean', false],
  ].map(([name, type, required]) => ({ name, type, required }))
  assert.deepEqual(sampleArgs({ name: 'x', description: '', args }), { q: '…', limit: 1, tags: [] })
})

test('tool names follow each client', () => {
  assert.equal(nativeName('claude', 'claude.user.repo', 'ping'), 'mcp__claude_user_repo__ping')
  assert.equal(nativeName('opencode', 'github', 'ping'), 'github_ping')
  assert.equal(bashTool('claude'), 'mcp__fledgent__Bash')
  assert.equal(bashTool('codex'), 'mcp__fledgent__bash')
  assert.equal(bashTool('opencode'), 'fledgent_bash')
  const { permission } = clientFacts.opencode.freehand.off.config
  assert.equal(permission[bashTool('opencode')], 'ask')
  assert.equal(commandLine(['--task', '', 'a b']), "--task '' 'a b'")
})

test('each client tool is either replaced by Bash or kept', () => {
  for (const { id, freehand } of Object.values(clientFacts)) {
    const names = [...freehand.replaced, ...freehand.kept].flatMap((x) => x.names)
    assert.equal(new Set(names).size, names.length, id)
  }
})

test('the launch options remove the tools the page calls replaced, and no other', () => {
  const names = (client, part) => clientFacts[client].freehand[part].flatMap((x) => x.names)
  const [, removed] = clientFacts.claude.freehand.off.args
  assert.deepEqual(removed.split(','), names('claude', 'replaced'))
  const { permission } = clientFacts.opencode.freehand.off.config
  const denied = Object.keys(permission).filter((x) => permission[x] === 'deny')
  // OpenCode treats write and patch as edits.
  for (const tool of names('opencode', 'replaced'))
    assert.ok(denied.includes(['write', 'patch'].includes(tool) ? 'edit' : tool), tool)
  for (const tool of names('opencode', 'kept')) assert.ok(!denied.includes(tool), tool)
})

test('another MCP server raises the tools before, never the tools after', () => {
  const tools = [1, 2, 3].map((n) => ({ name: 'tool' + n, description: '', args: [] }))
  const count = (...routes) => countTools({ freehand: { routes } }, 'claude')
  const none = count({ key: 'a', enabled: false, tools })
  assert.deepEqual([none.before, none.after, none.mcp], [28, 16, 0])
  const some = count({ key: 'a', enabled: true, tools }, { key: 'b', enabled: true })
  assert.deepEqual([some.before, some.after, some.mcp], [31, 16, 3])
  assert.deepEqual(
    some.unknown.map((r) => r.key),
    ['b'],
  )
  // Whatever is not replaced is kept, so the numbers on the page add up.
  assert.equal(some.before - some.replaced - some.mcp + 1, some.after)
})
