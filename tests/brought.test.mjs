// What the app brings, so that nobody has to install it, and the login profile that is read once.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { program, remove } from './program.mjs'
import { python } from './python.mjs'

const windows = process.platform === 'win32'
/** A computer that has nothing but its system. */
function bare(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'bare computer ')))
  const sessions = []
  t.after(async () => {
    for (const end of sessions) await end()
    remove(base)
  })
  const dir = (name) => {
    fs.mkdirSync(path.join(base, name), { recursive: true })
    return path.join(base, name)
  }
  const home = dir('home')
  const system = process.env.SystemRoot
  const env = windows
    ? {
        ...{ SystemRoot: system, PATH: `${system}\\System32;${system}`, PATHEXT: '.EXE;.CMD' },
        ...{ USERPROFILE: home, HOME: home, TEMP: dir('temp'), TMP: dir('temp') },
        ...{ ProgramFiles: dir('programs'), LOCALAPPDATA: dir('local'), APPDATA: dir('roaming') },
      }
    : { PATH: '/usr/bin:/bin', HOME: home, TMPDIR: dir('temp') }
  return { base, home, env, sessions, project: dir('my project') }
}
/** A session of Freehand. It answers one command after the other. */
function session({ env, project, sessions }) {
  const args = ['-ISB', '-X', 'utf8', path.resolve('dist/freehand.pyz'), project, 'claude']
  const p = spawn(python, [...args, 'ra-123456781234567812345678', 'app'], {
    env,
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  sessions.push(async () => {
    p.stdin.end()
    if (p.exitCode === null) await new Promise((done) => p.on('exit', done))
  })
  const lines = createInterface({ input: p.stdout })[Symbol.asyncIterator]()
  let id = 0
  const send = async (method, params = {}) => {
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n')
    return JSON.parse((await lines.next()).value).result
  }
  const ready = send('initialize')
  return async (command) => {
    await ready
    const { content } = await send('tools/call', { name: 'Bash', arguments: { command, timeout_s: 20 } })
    return content[0].text.replace(/\n?\[exit 0, .*\]$/, '')
  }
}
const own = !process.env.FLEDGENT_PYTHON && 'the Python of the app is not the one that is tested'

test('the Python of the app needs nothing from the computer and never writes into the app', (t) => {
  const { env, base } = bare(t)
  const code = `import ssl, sqlite3, pydantic, sys
class A(pydantic.BaseModel):
    n: int
assert A(n='1').n == 1 and ssl.OPENSSL_VERSION
print(sys.version_info[:2], sys.executable)`
  const said = spawnSync(python, ['-IB', '-c', code], { env, cwd: base, encoding: 'utf8' })
  assert.equal(said.status, 0, said.stderr)
  if (!own) return
  assert.match(said.stdout, /^\(3, 13\)/)
  const all = fs.readdirSync('dist/python', { recursive: true })
  assert.ok(all.some((file) => file.endsWith('.pyc')))
  assert.deepEqual(
    all.filter((file) => file.endsWith('.py') || file.includes('__pycache__')),
    [],
  )
  const notices = fs.readFileSync('dist/NOTICES.txt', 'utf8')
  assert.match(notices, /The Python that comes with Fledgent/)
  if (windows) assert.match(notices, /The Bash that comes with Fledgent on Windows/)
})

test(
  'Windows • a session works on a computer without Python and without Git',
  { skip: !windows && 'every other system has Bash', timeout: 60000 },
  async (t) => {
    const f = bare(t)
    const bash = session(f)
    assert.equal(await bash('command -v bash git; echo "${PWD##*/}"'), '/usr/bin/bash\nmy project')
    assert.equal(
      await bash(
        `printf 'b\\na\\nb\\n' > 'a list.txt' && sort 'a list.txt' | uniq -c | awk '{print $2 $1}'`,
      ),
      'a1\nb2',
    )
    assert.equal(fs.readFileSync(path.join(f.project, 'a list.txt'), 'utf8'), 'b\na\nb\n')
    assert.equal(
      await bash(`grep -rl a . | sed 's/list/file/'; find . -type f | wc -l`),
      './a file.txt\n1',
    )
    assert.equal(
      await bash('tar -czf /tmp/x.tgz . && tar -tzf /tmp/x.tgz | tail -1; rm /tmp/x.tgz'),
      './a list.txt',
    )
    assert.equal(await bash('cygpath -m ~'), f.home.replaceAll('\\', '/'))
    // The same through the app, as a client starts it.
    const run = (...line) =>
      spawnSync(program, line, {
        env: { ...f.env, FLEDGENT_LOCALE: 'en' },
        cwd: f.project,
        encoding: 'utf8',
      })
    assert.equal(run('init', f.project, '--client', 'claude').status, 0)
    const made = run('resource', 'a list.txt')
    assert.equal(made.status, 0, made.stderr)
  },
)

test('the login profile is read once, and again after it has changed', { timeout: 60000 }, async (t) => {
  const f = bare(t)
  const profile = path.join(f.home, '.bash_profile'),
    count = path.join(f.base, 'count')
  const write = (word) =>
    fs.writeFileSync(
      profile,
      `echo x >> '${count.replaceAll('\\', '/')}'
export WORD=${word} PATH="$HOME/tools:$PATH"
greet() { echo "$1 $WORD"; }
shopt -s extglob
list=(one 'two three')
`,
    )
  const reads = () => fs.readFileSync(count, 'utf8').length / 2
  const show =
    'greet hello; echo "${list[1]}"; x=aab; echo "${x##+(a)}"; case $PATH in "$HOME/tools:"*) echo first;; esac'
  write('world')
  const bash = session(f)
  // Until the profile is known, a command reads it itself. Nobody has to wait for that.
  const answers = []
  for (let i = 0; i < 4; i++) answers.push(await bash(show))
  while (!(await bash('shopt -q login_shell || echo plain')).includes('plain'))
    await new Promise((done) => setTimeout(done, 50))
  const before = reads()
  for (let i = 0; i < 4; i++) answers.push(await bash(show))
  assert.equal(reads(), before)
  assert.deepEqual([...new Set(answers)], ['hello world\ntwo three\nb\nfirst'])
  // A script that a command starts keeps what the command has set.
  assert.equal(
    await bash(`WORD=mine bash -c 'echo $WORD; type freehand | head -1'`),
    'mine\nfreehand is a function',
  )
  assert.equal(await bash('echo "[$FLEDGENT_BASH_ENV]"; false; echo $?'), '[]\n1')
  write('moon')
  assert.match(await bash('greet hello'), /^hello moon/)
})

test(
  'a profile that does more than to set things gets its login shell',
  { timeout: 60000 },
  async (t) => {
    const f = bare(t)
    fs.writeFileSync(path.join(f.home, '.bash_profile'), `trap 'echo bye' EXIT\n`)
    const bash = session(f)
    for (let i = 0; i < 4; i++) assert.equal(await bash('echo hello; sleep 0.3'), 'hello\nbye')
    assert.match(await bash('shopt -q login_shell && echo login'), /login/)
  },
)
