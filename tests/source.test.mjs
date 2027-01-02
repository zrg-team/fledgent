import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { build } from 'esbuild'
import { home } from './home.mjs'

const { outputFiles } = await build({
  entryPoints: ['apps/ui/src/features/running/source.ts'],
  bundle: true,
  format: 'esm',
  write: false,
})
const { byWhom, openFiles, placesToShow, sourceMood, splitCommits } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)

const who = ['-c', 'user.name=x', '-c', 'user.email=x@example.invalid', '-c', 'core.autocrlf=false']
const gitIn = (w, cwd) =>
  function git(...args) {
    const said = spawnSync('git', [...who, ...args], { cwd, env: w.env, encoding: 'utf8' })
    assert.equal(said.status, 0, said.stderr)
    return said.stdout.trim()
  }
/** Asks until the answer is as wanted. The app looks again only after a pause. */
async function until(ask, right) {
  let seen
  for (let n = 0; n < 60; n++) {
    seen = await ask()
    if (right(seen)) return seen
    await sleep(300)
  }
  assert.fail(JSON.stringify(seen, null, 1))
}

test('Files follows Git ignore rules, changes, staging and commits in a project subfolder', async (t) => {
  const w = await home(t)
  const git = gitIn(w, w.dir('repo'))
  git('init', '-q', '-b', 'main')
  w.put('repo/shop/.gitignore', '.cache/\n*.log\n')
  w.put('repo/shop/.config', 'v1')
  w.put('repo/shop/old.txt', 'old')
  git('add', '.')
  git('commit', '-qm', 'initial')
  w.put('repo/shop/.config', 'v2')
  w.put('repo/shop/.cache/data', 'data')
  w.put('repo/shop/foo.log', 'data')
  w.put('repo/shop/new file.txt', 'new')
  w.put('repo/unrelated', 'other')
  git('mv', 'shop/old.txt', 'shop/new.txt')
  w.start()
  const { agents } = await w.ask({
    op: 'create',
    name: 'shop',
    root: w.dir('repo/shop'),
    client: 'claude',
  })
  const { id } = agents[0]
  const marks = async () => Object.fromEntries(await w.ask({ op: 'filesStatus', id }))
  const ignored = { '.cache': 'ignored', 'foo.log': 'ignored' }
  assert.deepEqual(await marks(), {
    ...ignored,
    '.config': 'modified',
    'new file.txt': 'untracked',
    'new.txt': 'renamed',
  })
  git('add', 'shop')
  assert.deepEqual(await marks(), {
    ...ignored,
    '.config': 'staged',
    'new file.txt': 'added',
    'new.txt': 'renamed',
  })
  git('commit', '-qm', 'changed')
  assert.deepEqual(await marks(), ignored)
})

test('What is changed, committed and pushed in a project and its worktree', async (t) => {
  const w = await home(t)
  const shop = w.dir('shop')
  const git = gitIn(w, shop)
  git('init', '-q', '-b', 'main')
  w.put('shop/a.txt', 'one\ntwo\n')
  w.put('shop/old name.txt', 'the same\ntext\nas before\n')
  git('add', '.')
  git('commit', '-q', '-m', 'Begin')
  git('remote', 'add', 'origin', 'https://me:hunter2hunter2@github.com/me/shop.git')
  git('update-ref', 'refs/remotes/origin/main', 'HEAD')
  git('branch', '-q', '--set-upstream-to=origin/main')
  git('commit', '-q', '--allow-empty', '-m', 'Not sent yet', '-m', 'Why it was done.')
  git('worktree', 'add', '-q', '-b', 'fix', '../shop-fix')
  w.put('shop/a.txt', 'one\n2\nthree\n')
  w.put('shop/new.txt', 'new\n')
  git('mv', 'old name.txt', 'name.txt')
  w.put('shop-fix/a.txt', 'one\n')

  const id = w.init('shop')
  w.start()
  const look = (busy) => w.ask({ op: 'liveSource', id, ...(busy && { busy }) })
  const seen = await look()
  assert.equal(seen.system, 'Git')
  assert.equal(seen.problem, null)
  const [main, fix] = seen.places
  assert.equal(seen.places.length, 2)
  assert.deepEqual([main.id, main.branch, main.upstream], ['', 'main', 'origin/main'])
  assert.deepEqual([main.ahead, main.behind], [1, 0])
  const list = Object.fromEntries(
    main.files.map((f) => [f.path, [f.how, f.from, f.staged, f.more, f.less]]),
  )
  assert.deepEqual(list['a.txt'], ['changed', null, false, 2, 1])
  assert.deepEqual(list['new.txt'], ['new', null, false, 1, 0])
  assert.deepEqual(list['name.txt'], ['moved', 'old name.txt', true, 0, 0])
  assert.deepEqual(
    main.commits.map((c) => [c.title, c.sent]),
    [
      ['Not sent yet', false],
      ['Begin', true],
    ],
  )
  assert.deepEqual(main.web, { name: 'GitHub', commit: 'https://github.com/me/shop/commit/' })
  // The password in the address of the remote stays on the computer, and out of the window.
  assert.doesNotMatch(JSON.stringify(seen), /hunter2/)
  // A new worktree has not committed anything. What the project has to push is not its work.
  assert.deepEqual([fix.branch, fix.changed, fix.ahead], ['fix', 1, 0])

  const diff = await w.ask({ op: 'liveDiff', id, tree: '', path: 'a.txt' })
  assert.deepEqual(
    diff.patch.map(([, line]) => line),
    [' one', '-two', '+2', '+three'],
  )
  const commit = await w.ask({ op: 'liveCommit', id, tree: '', commit: main.commits[0].id })
  assert.deepEqual([commit.body, commit.files.length], ['Why it was done.', 0])
  // Only a commit by its ID, and only a file inside the folder.
  for (const bad of [
    { op: 'liveCommit', id, tree: '', commit: '--output=x' },
    { op: 'liveDiff', id, tree: '', path: '../outside.txt' },
  ]) {
    const { ok, data } = await w.reply(bad)
    assert.ok(!ok || data === null, JSON.stringify({ bad, data }))
  }

  // Looking must not change anything in the repository.
  const index = path.join(shop, '.git/index')
  const before = fs.statSync(index).mtimeMs
  await look()
  assert.equal(fs.statSync(index).mtimeMs, before)

  git('add', '.')
  git('commit', '-q', '-m', 'All of it')
  const clean = await until(look, (x) => x.places[0].changed === 0)
  assert.deepEqual([clean.places[0].ahead, clean.places[0].commits[0].title], [2, 'All of it'])

  // Two branches that changed the same line.
  const inFix = gitIn(w, path.join(w.base, 'shop-fix'))
  inFix('commit', '-q', '-a', '-m', 'Other')
  assert.notEqual(spawnSync('git', [...who, 'merge', 'fix'], { cwd: shop, env: w.env }).status, 0)
  const torn = await until(look, (x) => x.places[0].doing === 'merge')
  assert.deepEqual(
    torn.places[0].files.filter((f) => f.how === 'conflict').map((f) => f.path),
    ['a.txt'],
  )
})

test('A file that a command has written says which session ran it', async (t) => {
  const w = await home(t)
  const git = gitIn(w, w.dir('shop'))
  git('init', '-q', '-b', 'main')
  w.put('shop/a.txt', 'one\n')
  w.put('shop/b.txt', 'one\n')
  git('add', '.')
  git('commit', '-q', '-m', 'Begin')
  git('worktree', 'add', '-q', '-b', 'fix', '../shop-fix')
  const id = w.init('shop')

  // The session works in the project, and its script changes a file in the worktree as well.
  const at = Date.now()
  const line = (type, seconds, content) =>
    JSON.stringify({
      type,
      timestamp: new Date(at + seconds * 1000).toISOString(),
      message: { content },
    })
  const command =
    "cd ../shop-fix && python - <<'EOF'\nsave('a.txt')\nEOF\nsed -i s/one/two/ ../shop/a.txt"
  const call = { type: 'tool_use', id: 'x', name: 'mcp__fledgent__Bash', input: { command } }
  w.put(
    'claude/projects/shop/s-1.jsonl',
    [
      line('assistant', -2, [call]),
      line('user', 20, [{ type: 'tool_result', tool_use_id: 'x', content: '' }]),
    ].join('\n') + '\n',
  )
  for (const file of ['shop/a.txt', 'shop/b.txt', 'shop-fix/a.txt']) w.put(file, 'two\n')
  w.start()
  const sessions = [{ client: 'claude', key: 's-1' }]
  // The first answer does not wait for long logs.
  const seen = await until(
    () => w.ask({ op: 'liveSource', id, sessions }),
    ({ places }) => places.some((p) => p.files.some((f) => f.by)),
  )
  const by = seen.places.map((p) => p.files.map((f) => [f.path, f.by?.key ?? null]))
  assert.deepEqual(by, [
    [
      ['a.txt', 's-1'],
      // Written at the same time, and no command names it.
      ['b.txt', null],
    ],
    [['a.txt', 's-1']],
  ])
})

test('A project without source control has none, and another system is named', async (t) => {
  const w = await home(t)
  w.dir('plain')
  w.dir('other/.svn')
  const plain = w.init('plain'),
    other = w.init('other')
  w.start()
  const none = await w.ask({ op: 'liveSource', id: plain })
  assert.deepEqual([none.system, none.problem, none.places], [null, null, []])
  const svn = await w.ask({ op: 'liveSource', id: other })
  assert.deepEqual([svn.system, svn.problem, svn.places], ['Subversion', 'other', []])
})

const now = 1800000000000
const file = (path, at = now, more = {}) => ({
  path,
  from: null,
  how: 'changed',
  staged: false,
  more: 1,
  less: 0,
  at,
  ...more,
})
const place = (more = {}) => ({
  ...{ id: '', path: 'C:/shop', branch: 'main', head: 'a', upstream: null, ahead: 0, behind: 0 },
  ...{ doing: null, files: [], changed: more.files?.length ?? 0, more: 0, less: 0 },
  ...{ commits: [], incoming: [], web: null, problem: null, ...more },
})
const session = (id, files, more = {}) => ({
  id,
  files: files.map(([path, at = now, tree = null]) => ({ path, at, tree })),
  ...more,
})

test('A change belongs to the session that wrote it last, and to none when somebody else did', () => {
  const at = now - 60 * 60000
  const files = [
    file('a'),
    file('b'),
    file('mine'),
    file('later'),
    file('gone', null),
    file('to', now, { from: 'was' }),
  ]
  const first = session('first', [['a', at], ['b'], ['gone'], ['was']])
  const second = session('second', [['a'], ['later', at], ['b', now, 'wt']])
  const over = session('over', [['mine']], { ended: now })
  const { groups, rest } = byWhom(place({ files }), [first, second, over])
  assert.deepEqual(
    groups.map(({ s, files }) => [s.id, files.map((f) => f.path)]),
    [
      ['first', ['b', 'gone', 'to']],
      ['second', ['a']],
    ],
  )
  // One was written long after the session, and the other by a session that has ended.
  assert.deepEqual(
    rest.map((f) => f.path),
    ['mine', 'later'],
  )
  const seen = { places: [place({ files }), place({ id: 'wt', files: [file('b')] })], left: 0 }
  const open = openFiles(seen, [first, second, over])
  assert.deepEqual([open.first.count, open.second.count, open.over], [3, 2, undefined])
  // A command is not in the files of its session. The app finds it by what it names and when it ran.
  const script = session('script', [], { client: 'codex', key: 'k' })
  const by = { client: 'codex', key: 'k' }
  const traced = place({ id: 'wt', branch: 'fix', files: [file('x', now, { by }), file('y')] })
  const found = byWhom(traced, [script])
  assert.deepEqual([found.groups[0].s.id, found.rest.length], ['script', 1])
  const { count, tree, branch } = openFiles({ places: [traced] }, [script]).script
  assert.deepEqual([count, tree, branch], [1, 'wt', 'fix'])
  assert.deepEqual(openFiles(undefined, [first]), {})
})

test('Worktrees in which nothing is open are only counted, and orange is for what needs somebody', () => {
  const places = [
    place(),
    place({ id: 'quiet' }),
    place({ id: 'busy' }),
    place({ id: 'unsent', ahead: 1 }),
    place({ id: 'half', doing: 'rebase' }),
  ]
  const { front, quiet } = placesToShow({ places, left: 3 }, [{ id: 's', tree: 'busy', files: [] }])
  assert.deepEqual(
    front.map((p) => p.id),
    ['', 'busy', 'unsent', 'half'],
  )
  assert.equal(quiet, 4)
  assert.deepEqual(places.map(sourceMood), ['off', 'off', 'off', 'off', 'look'])
  assert.equal(sourceMood(place({ files: [file('a', now, { how: 'conflict' })] })), 'look')
  const commits = [
    { id: '1', sent: false },
    { id: '2', sent: true },
  ]
  assert.deepEqual(splitCommits(place({ commits, ahead: 1 })).unsent.length, 1)
  // Commits of the project in a worktree of its own. They are not its work.
  assert.deepEqual(splitCommits(place({ commits, ahead: 0 })).unsent, [])
})
