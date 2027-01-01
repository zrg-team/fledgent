import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { program, remove } from './program.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: `
 export * from './model'
 export * from './draft'
 export * from './kitItem'
 export * from './catalog'
 export * from './figure'
 export * from './art'
 export {TeamMember, TeamAsk, clients, clientFacts} from '@fledgent/contracts'
 `,
    resolveDir: 'apps/ui/src/features/team',
    loader: 'ts',
  },
  platform: 'node',
  bundle: true,
  write: false,
  format: 'esm',
  jsx: 'automatic',
  define: { 'navigator.languages': '["en"]' },
})
const lib = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)
const project = {
  id: 'ra-' + '0'.repeat(24),
  icon: { shape: 'bot', color: '#96ead1' },
}
const { make, roles, valid, sets, lesson, catalogFor, figure, sprites, PARTS } = lib
const members = []
for (const role of roles) members.push(make(role, members, project))

test('the role presets have distinct procedures, rules and outfits and a valid saved form', () => {
  assert.equal(roles.length, 24)
  assert.equal(new Set(members.map((m) => m.prompt)).size, 24)
  assert.equal(new Set(members.map((m) => JSON.stringify(m.look))).size, 24)
  for (const m of members) {
    assert.ok(m.skills.own.length, m.name)
    assert.equal(m.servers.right, 'ask')
    assert.equal(m.look.shape, undefined)
    assert.equal(m.memory.mode, 'reads')
    assert.ok(m.always.length)
    for (const id of m.skills.own) {
      assert.ok(lesson(id).length > 70, id)
      assert.equal(m.skills.texts[id], lesson(id))
    }
  }
  for (const [name, , ids] of sets)
    for (const id of ids)
      assert.ok(
        roles.find((r) => r.role === id),
        name,
      )
  assert.equal(catalogFor('vi').roles.length, 24)
  assert.equal(catalogFor('vi').sets.length, 6)
  for (const id of Object.keys(lib.lessons)) assert.ok(catalogFor('vi').lessons[id])
  const q = { op: 'teamSave', members, id: project.id, revision: 1 }
  assert.ok(lib.TeamAsk.safeParse(JSON.parse(JSON.stringify(q))).success)
  assert.equal(
    lib.TeamMember.safeParse({ ...members[0], always: Array(6).fill('rule') }).success,
    false,
  )
  assert.equal(lib.TeamMember.safeParse({ ...members[0], name: '@Other' }).success, false)
})

test('one hundred members are named unambiguously, with reserved task owners excluded', () => {
  const people = []
  for (let i = 0; i < 100; i++) people.push(make(roles[i % roles.length], people, project))
  assert.equal(new Set(people.map((m) => m.name)).size, 100)
  assert.equal(new Set(people.map((m) => m.id)).size, 100)
  for (const name of [
    'You',
    'Unassigned',
    ' rivet ',
    ...lib.clients,
    ...lib.clients.map((c) => lib.clientFacts[c].name),
  ])
    assert.ok(!valid(name, people), name)
  assert.ok(people.every((m) => !m.look.shape))
  assert.ok(
    lib.TeamAsk.safeParse({
      op: 'teamSave',
      members: people,
      id: project.id,
      revision: 0,
    }).success,
  )
  const first = people[0].look
  const view = figure(first, project.icon, true)
  assert.equal(view, figure({ ...first }, project.icon, true))
  assert.notDeepEqual(view, figure(first, { ...project.icon, shape: 'frog' }, true))
})

test('role defaults can pin an enabled preset but never start or enable a server', () => {
  const routes = [
    { name: 'graph', preset: 'codegraph', enabled: true },
    { name: 'review', preset: 'code-review-graph', enabled: true },
    { name: 'off', preset: 'context7', enabled: false },
  ]
  const view = { ...project, freehand: { routes } }
  assert.deepEqual(make(roles[0], [], view).servers.own, ['graph'])
  assert.deepEqual(make(roles[1], [], view).servers.own, ['review'])
})

const design = {
  ...project,
  policy: {
    skills: [{ name: 'check-docs', description: 'private description' }],
  },
  kit: { skills: [{ name: 'ui-review' }] },
  freehand: {
    routes: [
      {
        name: 'graph',
        enabled: true,
        key: 'secret',
        tools: [{ name: 'read' }, { name: 'write' }],
      },
      { name: 'off', enabled: false },
    ],
  },
}
const propose = (patch, draft) => lib.propose(patch, draft, design, members, 'en')
test('chat drafts keep project DNA and update only the requested member fields across turns', () => {
  const first = propose({
    role: 'reviewer',
    name: 'Lens',
    title: 'Release reviewer',
    prompt: 'Read the diff.',
    always: ['Start with risks.'],
    look: { hat: 'cap', main: '#123abc', right: 'laptop' },
    skills: {
      project: false,
      own: ['review-by-weight', 'check-docs', 'test-it'],
      texts: { 'test-it': 'Check the result.' },
    },
    servers: {
      project: false,
      own: ['graph'],
      right: 'look',
      rights: { graph: 'ask' },
      tools: { graph: { write: false } },
    },
    memory: { mode: 'private', notes: ['Friday releases.'] },
  })
  const { member } = first
  assert.equal(member.name, 'Lens 2')
  assert.equal(member.look.shape, undefined)
  assert.equal(member.look.color, undefined)
  assert.equal(member.look.hat, 'cap')
  assert.equal(member.skills.texts['review-by-weight'], lesson('review-by-weight'))
  assert.equal(member.skills.texts['check-docs'], undefined)
  assert.equal(member.servers.rights.graph, 'ask')
  const before = structuredClone(first)
  const next = propose(
    {
      look: { left: 'hammer', top: '#efefef' },
      prompt: 'Check deployment.',
      skills: {
        own: ['ui-review', 'test-it'],
        texts: { 'test-it': 'Go again.' },
      },
      servers: { tools: { graph: { read: false } } },
    },
    first,
  )
  assert.deepEqual(first, before)
  assert.equal(next.member.id, member.id)
  assert.equal(next.member.look.right, undefined)
  assert.equal(next.member.look.hat, 'cap')
  assert.equal(next.member.look.main, '#123abc')
  assert.deepEqual(next.member.always, member.always)
  assert.deepEqual(next.member.memory, { mode: 'private' })
  assert.deepEqual(next.notes, ['Friday releases.'])
  assert.deepEqual(next.member.skills.texts, { 'test-it': 'Go again.' })
  assert.deepEqual(next.member.servers.tools.graph, {
    write: false,
    read: false,
  })
  assert.deepEqual(next.member.servers.own, ['graph'])
  const cleared = propose({ always: [], memory: { notes: [] }, servers: { own: [] } }, next)
  assert.deepEqual(cleared.member.always, [])
  assert.deepEqual(cleared.notes, [])
  assert.deepEqual(cleared.member.servers.own, [])
  assert.ok(lib.TeamMember.safeParse(cleared.member).success)
  const changed = propose({ role: 'writer', client: lib.clients[0] }, cleared)
  assert.equal(changed.member.defaults, 'writer@1')
  assert.equal(changed.member.client, lib.clients[0])
  assert.deepEqual(changed.member.look, cleared.member.look)
  assert.equal(propose({ client: null }, changed).member.client, undefined)
})

test('the setup client sees only choices and the draft, never private grants or another profile', () => {
  const draft = propose({ role: 'tester', prompt: 'Start here' })
  const { member } = draft
  member.servers.keys = { private: 'secret' }
  member.skills.packages = { other: 'secret' }
  member.base.prompt = 'secret'
  const context = lib.draftContext(design, draft)
  assert.equal(context.recent, undefined)
  assert.deepEqual(context.choices.servers, [{ name: 'graph', tools: ['read', 'write'] }])
  assert.deepEqual(context.choices.skills, ['ui-review', 'check-docs'])
  assert.doesNotMatch(JSON.stringify(context), /secret|private description|m-[0-9a-f]{8}-/)
  assert.ok(
    lib.TeamAsk.safeParse({
      op: 'teamAsk',
      mode: 'describe',
      id: design.id,
      members: [],
      key: 'q-create',
      locale: 'en',
      text: 'Change the hat',
      draft: context,
    }).success,
  )
})

test('a mentioned member keeps their ID, appearance and private installations through a preview', () => {
  const { member } = propose({ name: 'Tick', role: 'reviewer', prompt: 'Check deadlines.' })
  member.look.shape = 'frog'
  member.skills.own.push('audit')
  member.skills.packages = { audit: 'a'.repeat(32) }
  member.servers.own.push('private')
  member.servers.keys = { private: 'b'.repeat(32) }
  const original = structuredClone(member)
  const context = lib.editContext(design, member, 8)
  assert.deepEqual(context.editing, { member: member.id, revision: 8 })
  assert.deepEqual(context.current.memory.notes, [])
  assert.doesNotMatch(JSON.stringify(context), /a{32}|b{32}|frog/)
  const round = {
    id: 'q-update',
    editing: context.editing,
    initial: context.current,
    answers: [{ state: 'done', suggestion: { prompt: 'Report overdue tasks.' } }],
  }
  const { draft } = lib.previewOf(round, design, [member], 'en')
  assert.deepEqual(
    JSON.parse(JSON.stringify(draft.member)),
    JSON.parse(JSON.stringify({ ...original, prompt: 'Report overdue tasks.' })),
  )
  assert.deepEqual(member, original)
  assert.equal(lib.previewOf(round, design, [], 'en').draft, undefined)
  const changed = structuredClone(draft)
  changed.member.skills.own = changed.member.skills.own.filter((name) => name !== 'audit')
  changed.member.skills.packages = {}
  const next = lib.draftContext(design, changed, context.editing)
  const turn = {
    ...round,
    initial: next.current,
    answers: [{ state: 'done', suggestion: { title: 'Tracker' } }],
  }
  const { draft: updated } = lib.previewOf(turn, design, [member], 'en')
  assert.equal(updated.member.skills.packages.audit, undefined)
  assert.deepEqual(updated.member.servers.keys, original.servers.keys)
})

test('unusable suggestions never replace the preview or introduce grants and unknown names', () => {
  const draft = propose({ name: 'Sample', role: 'writer' })
  const before = structuredClone(draft)
  assert.equal(propose({}, draft), draft)
  assert.equal(lib.propose('not JSON', draft, design, [], 'en'), undefined)
  for (const patch of [
    { id: 'm-other' },
    { look: { shape: 'frog' } },
    { look: { color: '#ffff00' } },
    { role: 'made-up' },
    { always: Array(6).fill('rule') },
    { look: { hat: 'frog' } },
    { look: { main: 'url(test)' } },
    { servers: { own: ['off'] } },
    { servers: { rights: { missing: 'all' } } },
    { servers: { tools: { graph: { unknown: false } } } },
    { servers: { keys: { graph: '0'.repeat(32) } } },
    { skills: { own: ['made-up'] } },
    { skills: { packages: { skill: '0'.repeat(32) } } },
    { memory: { notes: ['  '] } },
    { memory: { op: 'share' } },
  ])
    assert.equal(propose(patch, draft), undefined, JSON.stringify(patch))
  assert.deepEqual(before, draft)
})

test('a member can keep an inherited skill without replacing a private procedure', () => {
  const { addKitItem, itemState } = lib
  const member = make(roles[0], [], project)
  const before = structuredClone(member)
  const name = 'browser-testing'
  assert.equal(itemState(member, 'skills', name), 'inherited')
  const added = addKitItem(member, 'skills', name)
  assert.deepEqual(member, before)
  assert.deepEqual(added, {
    ...before,
    skills: { ...before.skills, own: [...before.skills.own, name] },
  })
  assert.equal(itemState(added, 'skills', name), 'added')
  assert.equal(addKitItem(added, 'skills', name), added)
  const procedure = member.skills.own[0]
  assert.equal(itemState(added, 'skills', procedure), 'private')
  assert.equal(addKitItem(added, 'skills', procedure), added)
})

test('adding a server without the rest of the project clears its exclusion and keeps rights and locks', () => {
  const { addKitItem, itemState } = lib
  const member = make(roles[0], [], project)
  member.servers = {
    project: false,
    own: ['docs'],
    off: ['graph', 'files'],
    right: 'ask',
    rights: { graph: 'look' },
    tools: { graph: { upload: false } },
  }
  const before = structuredClone(member)
  assert.equal(itemState(member, 'servers', 'other'), 'available')
  assert.equal(itemState(member, 'servers', 'graph'), 'off')
  const added = addKitItem(member, 'servers', 'graph')
  assert.deepEqual(member, before)
  assert.deepEqual(added, {
    ...before,
    servers: { ...before.servers, own: ['docs', 'graph'], off: ['files'] },
  })
  assert.equal(itemState(added, 'servers', 'graph'), 'added')
  assert.equal(addKitItem(added, 'servers', 'graph'), added)
})

test('fit uses tags before titles and declines to guess a missing role', () => {
  const task = {
    title: 'Update the guide',
    tags: ['test'],
    description: 'Release',
  }
  assert.equal(lib.matches(task, members), 'Fizz')
  assert.equal(lib.matches({ ...task, tags: [] }, members), 'Quill')
  assert.equal(lib.matches(task, [members[1]]), '')
})

test('all 48 characters can wear each part, including in the small view', () => {
  assert.equal(Object.keys(sprites).length, 48)
  for (const shape of Object.keys(sprites)) {
    for (const [slot, parts] of Object.entries(PARTS)) {
      for (const id of Object.keys(parts)) {
        const look = { shape, outfit: 'tee', [slot]: id }
        for (const bust of [false, true]) {
          const view = figure(look, project.icon, bust)
          assert.ok(view.under.length, shape)
          for (const group of [view.under, view.front, view.eyes])
            for (const [fill, d] of group) {
              if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(fill) || /NaN|undefined|Infinity/.test(d))
                assert.fail(JSON.stringify({ shape, slot, id, fill, d }))
            }
        }
      }
    }
  }
})
test('a saved role reaches the application and the memory program across fresh processes', (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'team-check-')))
  t.after(() => remove(home))
  const dir = (name) => {
    const p = path.join(home, name)
    fs.mkdirSync(p)
    return p
  }
  const cwd = dir('project')
  const env = {
    ...process.env,
    USERPROFILE: home,
    HOME: home,
    FLEDGENT_HOME: dir('app'),
    REPOAGENT_HOME: dir('legacy'),
    FREEHAND_HOME: dir('fh'),
    XDG_CONFIG_HOME: dir('cfg'),
    CLAUDE_CONFIG_DIR: dir('claude'),
    CODEX_HOME: dir('codex'),
    OPENCODE_DB: path.join(home, 'empty.db'),
    OPENCODE_CONFIG: '',
    OPENCODE_CONFIG_CONTENT: '',
  }
  for (const key of Object.keys(env))
    if (/^FLEDGENT_(SESSION_|MCP_|TERMINAL)/.test(key)) delete env[key]
  const invoke = (args, input) => {
    const r = spawnSync(program, args, {
      env,
      cwd,
      encoding: 'utf8',
      input,
      timeout: 15000,
      maxBuffer: 4e6,
    })
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
  }
  const id = invoke(['init', '--name', 'my-team', '--client', lib.clients[0]])
  // Only with Freehand does a session know the private notes of its member.
  invoke(['freehand', 'on'])
  const ask = (q) => {
    const reply = invoke(['_ask'], JSON.stringify({ id, ...q }))
    assert.ok(reply.ok, JSON.stringify(reply.message))
    return reply.data
  }
  const [one, two] = members
  const saved = ask({ op: 'teamSave', revision: 0, members: [one, two] })
  assert.equal(saved.revision, 1)
  assert.deepEqual(ask({ op: 'teamRead' }).members, saved.members)
  const note = (member, request) => ask({ op: 'teamMemory', member: member.id, request })
  const mine = note(one, {
    op: 'add',
    title: 'Personal check',
    text: 'Rivet keeps a blue pencil',
    search: 'tools',
  })
  assert.ok(mine.notes.some((n) => n.own && n.text.includes('blue pencil')))
  assert.equal(note(two, { op: 'list' }).notes.length, 0)
  let kept = 0
  for (const client of lib.clients) {
    const preview = (m) => ask({ op: 'teamPreview', client, member: m.id }).instructions
    const text = preview(one)
    assert.ok(text.includes(one.prompt) && text.includes(one.always[0]))
    assert.ok(text.includes(one.skills.own[0]))
    // A client that keeps the notes of a member itself starts with its list, and is not told twice.
    const keeps = text.includes('memory folder belongs to you alone')
    assert.equal(text.includes('own/personal-check') && text.includes('blue pencil'), !keeps)
    if (keeps) kept++
    assert.doesNotMatch(preview(two), /personal-check|blue pencil/)
  }
  assert.equal(kept, 1)
  const n = mine.notes.find((n) => n.own)
  if (mine.shared) {
    const copy = note(one, { op: 'share', id: n.id, seen: n.seen })
    assert.ok(note(two, { op: 'list' }).notes.some((n) => n.title === 'Personal check' && !n.own))
    note(one, { op: 'undo', token: copy.token })
    assert.equal(note(two, { op: 'list' }).notes.length, 0)
  }
})

test('copying a profile leaves member-only installations with their owner', () => {
  const original = make(roles[0], [], project)
  const member = structuredClone(original)
  member.skills.packages = { guide: 'a'.repeat(32) }
  member.skills.own.push('guide')
  member.servers.keys = { docs: 'b'.repeat(32) }
  member.servers.own.push('docs')
  for (const [kind, name] of [
    ['skills', 'guide'],
    ['servers', 'docs'],
  ]) {
    assert.equal(lib.itemState(member, kind, name), 'private')
    assert.equal(lib.addKitItem(member, kind, name), member)
  }
  assert.deepEqual(lib.copyProfile(member), original)
  assert.ok(member.skills.packages.guide && member.servers.keys.docs)
})
