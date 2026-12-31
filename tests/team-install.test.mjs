import assert from 'node:assert/strict'
import fs from 'node:fs'
import { from, registry } from './teamRegistry.mjs'
import path from 'node:path'
import { test } from 'node:test'
import { home, until } from './home.mjs'
import { program } from './program.mjs'

const person = (id, name, project) => ({
  id,
  name,
  role: 'reviewer',
  title: 'Reviewer',
  prompt: 'Review changes.',
  always: [],
  memory: { project: true },
  look: {},
  defaults: 'reviewer@1',
  skills: { project, own: [], off: [], texts: {} },
  servers: { project, own: [], off: [], right: 'ask', rights: {}, tools: {} },
})

// Run inside a client launched by the app, with the session's real member binding.
function probe(app) {
  const { FLEDGENT_SESSION_AGENT: id, FLEDGENT_SESSION_MEMBER: member, CLAUDE_CONFIG_DIR } = process.env
  if (!id) return console.log('[]')
  const args = ['_gateway', '--root', process.cwd(), '--agent', id, '--client', 'claude']
  if (member) args.push('--member=' + member)
  function read(...words) {
    const { status, stdout, stderr } = require('node:child_process').spawnSync(app, args, {
      input: [...words, ''].join('\0'),
      encoding: 'utf8',
      timeout: 10000,
    })
    return { status, stdout, stderr }
  }
  const result = { servers: read('mcp'), skills: read('skills'), skill: read('skill', 'private-review') }
  const file = require('node:path').join(CLAUDE_CONFIG_DIR, (member || 'project') + '.json')
  require('node:fs').writeFileSync(file + '.tmp', JSON.stringify(result))
  require('node:fs').renameSync(file + '.tmp', file)
}

async function setup(t) {
  const w = await home(t, { claude: '(' + probe.toString() + ')(' + JSON.stringify(program) + ')' })
  const pages = await registry(t, w)
  w.put(
    'project/.mcp.json',
    JSON.stringify({ mcpServers: { fromrepo: { command: process.execPath, args: ['--version'] } } }),
  )
  const id = w.init('project')
  w.start()
  const members = [person('m-lens', 'Lens', false), person('m-fizz', 'Fizz', true)]
  const book = await w.ask({ op: 'teamSave', id, members, revision: 0 })
  const agent = async () => (await w.ask({ op: 'list' })).agents[0]
  // Only with Freehand does a session reach the servers and skills of its member.
  await w.ask({ op: 'freehand', id, version: (await agent()).version, enabled: true })
  const routes = (await agent()).freehand.routes
  const route = (name) => routes.find((r) => r.name === name)
  const target = { id, member: members[0].id, revision: book.revision }
  const skill = { op: 'teamInstallSkill', ...target, from }
  const server = { op: 'teamInstallServer', ...target, key: route('repo-links').key }
  return { w, pages, id, book, agent, skill, server, route }
}

test('a direct install survives reopening and is usable only by the chosen member', async (t) => {
  const { w, id, book, agent, skill, server, route } = await setup(t)
  // The client profile is required for terminalStart. The project has no selected skills or MCP servers.
  await w.ask({ op: 'install', id, version: (await agent()).version, client: 'claude' })
  const downloaded = await w.ask(skill)
  const builtin = await w.ask({ ...server, revision: downloaded.revision })
  const spec = { name: 'private-docs', transport: 'http', url: 'https://example.invalid/docs' }
  const installed = await w.ask({
    op: server.op,
    id,
    member: server.member,
    spec,
    revision: builtin.revision,
  })
  const [one, two] = installed.members
  assert.deepEqual(two, book.members[1])
  assert.equal(one.skills.project, false)
  assert.deepEqual(one.skills.own, ['private-review'])
  assert.match(one.skills.packages['private-review'], /^[0-9a-f]{32}$/)
  assert.deepEqual(one.skills.texts, {})
  assert.equal(one.servers.project, false)
  assert.equal(one.servers.right, 'ask')
  assert.deepEqual(one.servers.own, ['repo-links', 'private-docs'])
  assert.equal(one.servers.keys['repo-links'], route('repo-links').key)
  assert.match(one.servers.keys['private-docs'], /^[0-9a-f]{32}$/)
  await w.ask({ op: 'teamSave', id, members: installed.members, revision: installed.revision })

  w.start()
  assert.deepEqual((await w.ask({ op: 'teamRead', id })).members, installed.members)
  const outline = { op: 'teamServerTools', id, key: server.key }
  const { tools } = await w.ask({ ...outline, member: one.id })
  assert.ok(tools.some((tool) => tool.name === 'broken_links'))
  assert.equal((await w.reply({ ...outline, member: two.id })).message.code, 'mcpNotEnabled')
  const current = await agent()
  assert.equal(current.freehand.routes.find((r) => r.name === 'repo-links').enabled, false)
  assert.ok(!current.freehand.routes.some((r) => r.name === spec.name))
  assert.ok(!current.kit.skills.some((s) => s.name === 'private-review'))
  assert.equal((await w.ask({ op: 'marketSkill', agent: id, from })).installed, false)
  for (const root of ['project/.agents', 'project/.claude', 'claude', 'codex']) {
    assert.ok(!fs.existsSync(path.join(w.base, root, 'skills', 'private-review')), root)
  }
  const preview = async (member) =>
    (await w.ask({ op: 'teamPreview', id, member, client: 'claude' })).instructions
  const mine = await preview(one.id)
  for (const name of [...one.skills.own, ...one.servers.own]) assert.ok(mine.includes(name), mine)
  assert.doesNotMatch(await preview(two.id), /private-review|repo-links|private-docs/)

  for (const member of [one.id, two.id, undefined]) {
    await w.ask({ op: 'terminalStart', agent: id, member, client: 'claude' })
    const file = path.join(w.env.CLAUDE_CONFIG_DIR, (member || 'project') + '.json')
    await until(() => fs.existsSync(file), 'Freehand access for ' + (member || 'project'))
    const { servers, skills, skill: read } = JSON.parse(fs.readFileSync(file, 'utf8'))
    assert.equal(servers.status, 0, servers.stderr)
    assert.equal(skills.status, 0, skills.stderr)
    const selected = member === one.id
    for (const name of one.servers.own)
      assert.equal(JSON.parse(servers.stdout).includes(name), selected, name)
    assert.equal(skills.stdout.includes('private-review'), selected)
    assert.equal(read.status, selected ? 0 : 1, read.stderr)
    if (selected) {
      assert.match(read.stdout, /references\/colors\.md/)
      const files = read.stdout.match(/Files of this skill: (.+)/)[1]
      assert.equal(fs.readFileSync(path.join(files, 'references/colors.md'), 'utf8'), 'Contrast guide')
    }
  }
})

test('a stale or missing recipient cannot turn an install into a project grant or bypass review', async (t) => {
  const { w, pages, id, book, skill, server, route, agent } = await setup(t)
  for (const request of [skill, server]) {
    assert.equal((await w.reply({ ...request, revision: 0 })).message.code, 'dataChanged')
    assert.equal((await w.reply({ ...request, member: 'm-gone' })).message.code, 'permissionChanged')
  }
  pages['/skills/v1/skills/audit/' + from.id] = {
    audits: [{ provider: 'Scanner', status: 'fail', summary: 'Needs review' }],
  }
  assert.equal((await w.reply(skill)).message.code, 'skillRisky')
  const local = { ...server, key: route('fromrepo').key }
  assert.equal((await w.reply(local)).message.code, 'permissionChanged')
  assert.deepEqual(await w.ask({ op: 'teamRead', id }), book)
  const approved = await w.ask({ ...local, confirmed: true })
  assert.equal(approved.members[0].servers.keys.fromrepo, local.key)
  const reviewed = await w.ask({ ...skill, revision: approved.revision, risk: true })
  assert.deepEqual(reviewed.members[0].skills.own, ['private-review'])
  assert.deepEqual(reviewed.members[1], book.members[1])
  assert.equal((await w.ask({ op: 'marketSkill', agent: id, from })).installed, false)
  assert.equal((await agent()).freehand.routes.find((r) => r.name === 'fromrepo').enabled, false)
})
