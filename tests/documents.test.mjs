import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { DatabaseSync } from 'node:sqlite'
import { program, remove } from './program.mjs'

function setup(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'ra-docs-')))
  t.after(() => remove(base))
  const dir = (...p) => {
    const d = path.join(base, ...p)
    fs.mkdirSync(d, { recursive: true })
    return d
  }
  const root = dir('repo'),
    env = {
      ...process.env,
      FLEDGENT_HOME: dir('db'),
      CLAUDE_CONFIG_DIR: dir('claude'),
      CODEX_HOME: dir('codex'),
      XDG_CONFIG_HOME: dir('cfg'),
      OPENCODE_DB: path.join(base, 'opencode.db'),
      OPENCODE_CONFIG: '',
      OPENCODE_CONFIG_CONTENT: '',
    }
  const raw = (...args) => spawnSync(program, args, { cwd: root, env, encoding: 'utf8', timeout: 20000 })
  const ok = (...args) => {
    const r = raw(...args)
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
  }
  const write = (name, text) => {
    const file = path.resolve(root, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
    return file
  }
  ok('init', '--name', 'reader', '--client', 'claude')
  return { base, root, env, dir, raw, ok, write }
}
const testing = `# Testing
## Before a merge
- Run the unit tests before you merge.
- Always update the snapshots with the review script.
- [Never](https://example.com/x) skip **failing** tests.
## License
- You must keep this licence text and use it as is.
- Always include the licence file.
## Background
This project started as a small experiment.
It has three parts.
`

test('a folder becomes drafts, and only approved ones reach the agent', (t) => {
  const { ok, write, root } = setup(t)
  write('docs/testing.md', testing)
  write('docs/notes.md', '# Notes\nA short history of the team.\nWe met in the spring.\n')
  write('docs/node_modules/x/README.md', testing)
  write('docs/.cache/old.md', testing)
  write('docs/nested/.git/HEAD', 'ref')
  write('docs/nested/README.md', testing)
  write('docs/data.json', '{"run":"always run"}')
  const d = ok('docs', 'add', 'docs')
  assert.deepEqual(d.sources, [{ path: 'docs', folder: true }])
  assert.deepEqual(d.last, { files: 2, changed: 2, drafts: 1, plain: 1, skipped: 0, left: 0 })
  const [draft] = d.drafts
  assert.equal(draft.file, path.join('docs', 'testing.md'))
  assert.match(draft.body, /## Before a merge/)
  assert.match(draft.body, /- Never skip failing tests\./)
  assert.doesNotMatch(draft.body, /licence|example\.com|experiment/)
  assert.equal(draft.description, 'Before a merge · Testing')
  assert.equal(draft.proof.refs[0].id, path.join('docs', 'testing.md') + '#L3')
  assert.equal(ok('skills').skills.length, 0)
  const after = ok('docs', 'accept', draft.name)
  assert.equal(after.drafts.length, 0)
  assert.equal(ok('skills').skills[0].name, draft.name)
  // Nothing changed, so nothing new is offered.
  const again = ok('docs', 'read')
  assert.deepEqual(again.last, { files: 2, changed: 0, drafts: 0, plain: 0, skipped: 0, left: 0 })
  // A changed document offers an update of the same skill.
  fs.appendFileSync(
    path.join(root, 'docs', 'testing.md'),
    '## Before a merge\n- Check the merge log after you finish.\n',
  )
  const update = ok('docs', 'read')
  assert.equal(update.last.changed, 1)
  assert.equal(update.drafts[0].name, draft.name)
  assert.match(update.drafts[0].body, /merge log/)
})
test('a dismissed draft stays away until its text changes or the file is asked for', (t) => {
  const { ok, raw, write } = setup(t)
  write('GUIDE.md', testing)
  const [draft] = ok('docs', 'add', 'GUIDE.md').drafts
  assert.equal(ok('docs', 'dismiss', draft.name).drafts.length, 0)
  assert.equal(raw('docs', 'accept', draft.name).status, 1)
  write('GUIDE.md', testing + '\nOne more plain line of text.\n')
  assert.equal(ok('docs', 'read').drafts.length, 0)
  assert.equal(ok('docs', 'read', 'GUIDE.md').drafts[0].name, draft.name)
  // The text must still be the one the user read.
  write('GUIDE.md', testing.replace('unit tests', 'browser tests'))
  assert.equal(raw('docs', 'accept', draft.name).status, 1)
  assert.match(ok('docs', 'read').drafts[0].body, /browser tests/)
  const topic = ok('docs', 'read', 'GUIDE.md', '--query', 'review script').drafts
  assert.ok(topic.some((s) => s.description === 'review script' && /snapshots/.test(s.body)))
})
test('documents outside the repo are read only after they are added', (t) => {
  const { base, ok, raw, write } = setup(t)
  const file = write(path.join(base, 'shared', 'RULES.md'), testing)
  assert.equal(raw('docs', 'read', file).status, 1)
  assert.equal(raw('docs', 'add', path.join(base, 'missing')).status, 1)
  const d = ok('docs', 'add', path.dirname(file))
  assert.deepEqual(d.sources, [{ path: path.dirname(file), folder: true }])
  assert.equal(d.drafts[0].file, file)
  const gone = ok('docs', 'remove', path.dirname(file))
  assert.deepEqual([gone.sources, gone.drafts, gone.files], [[], [], {}])
  assert.equal(raw('docs', 'read', file).status, 1)
})
test('wrapped lines stay whole, and only real instructions become skills', (t) => {
  const { ok, write } = setup(t)
  write(
    'docs/BUILD.md',
    '---\ntitle: Always run this\n---\n# Build\n## Verification\n- Run the smoke test after you\n  change the renderer, and only\n  then ask for a review.\n' +
      '- Keep both folders in sync.\n\n```sh\n$ npm run compile\nexport X=1\n```\n## Colours\nThe sky is only blue at noon.\nOpen questions are listed here.\n' +
      'Set in 2008, the game has a phone.\n## Save files\n### Verification\n- Never edit a save by hand.\n- Check the version first.\n',
  )
  // The same guidance under another name is offered once.
  write('docs/COPY.md', '# Copy\n## Checks\n- Never edit a save by hand.\n- Check the version first.\n')
  const { drafts } = ok('docs', 'add', 'docs')
  assert.equal(drafts.length, 2)
  const build = drafts.find((s) => s.description === 'Build · Verification · Build')
  assert.match(
    build.body,
    /- Run the smoke test after you change the renderer, and only then ask for a review\./,
  )
  assert.match(build.body, /- npm run compile/)
  assert.doesNotMatch(build.body, /export X|sky|Never edit|Always run this/)
  assert.ok(build.proof.refs.some((r) => r.id.endsWith('#L6')))
})
test('a large folder is offered in small parts and nothing is lost', (t) => {
  const { ok, write } = setup(t)
  for (let i = 0; i < 5; i++)
    write(
      `docs/part${i}.md`,
      ['a', 'b', 'c']
        .map((x) => `## Topic ${i}${x}\n- Run step ${i}${x} first.\n- Never skip step ${i}${x}.\n`)
        .join(''),
    )
  const seen = new Set()
  let d = ok('docs', 'add', 'docs')
  assert.deepEqual([d.last.drafts, d.last.left], [6, 9])
  d = ok('docs', 'read')
  assert.deepEqual([d.drafts.length, d.last.drafts, d.last.left], [12, 6, 3])
  // Full. Drafts that wait for a decision are never pushed out.
  d = ok('docs', 'read')
  assert.deepEqual([d.drafts.length, d.last.drafts, d.last.left], [12, 0, 3])
  for (const s of d.drafts) seen.add(s.name)
  for (const s of d.drafts.slice(0, 4)) ok('docs', 'dismiss', s.name)
  d = ok('docs', 'read')
  assert.deepEqual([d.last.drafts, d.last.left], [3, 0])
  for (const s of d.drafts) seen.add(s.name)
  assert.equal(seen.size, 15)
  assert.equal(ok('docs', 'read').last.changed, 0)
})
test('one file joins the list, and a source removed during a reading stays removed', async (t) => {
  const { ok, write, env } = setup(t)
  write('GUIDE.md', testing)
  write('docs/BUILD.md', '# Build\n- Run the build first.\n- Never edit the output.\n')
  const one = ok('docs', 'read', 'GUIDE.md')
  assert.deepEqual(one.sources, [{ path: 'GUIDE.md', folder: false }])
  const a = (ok('docs', 'add', 'docs'), ok('show'))
  assert.equal(a.documents.drafts.length, 2)
  write('docs/BUILD.md', '# Build\n- Run the build twice.\n- Never edit the output.\n')
  // Both requests are open at the same time, as in the app.
  const app = spawn(program, ['--session'], { env })
  t.after(() => app.kill())
  const ref = { id: a.id, version: a.version }
  const messages = [
    { op: 'readDocuments', ...ref },
    { op: 'documents', ...ref, remove: 'docs' },
  ]
  for (const [call, message] of messages.entries())
    app.stdin.write(JSON.stringify({ call, message }) + '\n')
  const order = []
  for await (const line of createInterface({ input: app.stdout })) {
    const { call, reply } = JSON.parse(line)
    assert.equal(reply.ok, true, reply.error)
    if (order.push(call) === messages.length) app.stdin.end()
  }
  assert.deepEqual(order, [1, 0])
  const now = ok('show').documents
  assert.deepEqual(
    [now.sources.map((s) => s.path), now.drafts.map((s) => s.file), Object.keys(now.files)],
    [['GUIDE.md'], ['GUIDE.md'], ['GUIDE.md']],
  )
})
test('Vietnamese guidance and long paragraphs are understood', (t) => {
  const { ok, write } = setup(t)
  const long =
    'Luôn chạy kiểm thử trước khi gộp nhánh. ' + 'Phần này giải thích thêm bối cảnh. '.repeat(9)
  write('HUONG-DAN.md', `# Hướng dẫn\n## Trước khi gộp nhánh\n${long}\n1. Hãy kiểm tra lại giao diện.\n`)
  const [draft] = ok('docs', 'add', 'HUONG-DAN.md').drafts
  assert.match(draft.body, /Luôn chạy kiểm thử trước khi gộp nhánh\./)
  assert.match(draft.body, /- Hãy kiểm tra lại giao diện\./)
  assert.ok(draft.proof.refs.every((r) => r.line.length <= 240))
})
test(
  'the schedule reads by itself, works without history learning, and stops when turned off',
  { timeout: 90000 },
  async (t) => {
    const { ok, write, env } = setup(t)
    write('GUIDE.md', testing)
    ok('docs', 'add', 'GUIDE.md')
    assert.equal(ok('show').awake, false)
    ok('docs', 'every', 'hourly')
    // Reading the database is lighter than a command for every look.
    const db = new DatabaseSync(path.join(env.FLEDGENT_HOME, 'agents.db'), { timeout: 5000 })
    const documents = () => JSON.parse(db.prepare('SELECT body FROM agents').get().body).documents
    const until = async (done) => {
      for (let i = 0; i < 150 && !done(); i++) await sleep(200)
      assert.ok(done(), String(done))
    }
    try {
      await until(() => db.prepare('SELECT pulse FROM workers').get()?.pulse > 0)
      const now = ok('show')
      assert.equal(now.awake, true)
      assert.equal(now.running, false)
      // Make the last reading an hour old and change the document.
      write('GUIDE.md', testing.replace('unit tests', 'browser tests'))
      const before = now.documents.at - 3700000
      db.exec(`UPDATE agents SET body=json_set(body,'$.documents.at',${before})`)
      await until(() => documents().at !== before)
      assert.match(documents().drafts[0].body, /browser tests/)
    } finally {
      ok('docs', 'every', 'off')
      db.close()
      // The worker looks every three seconds and has to close its files.
      await sleep(3600)
    }
    assert.equal(ok('show').documents.every, 0)
  },
)
