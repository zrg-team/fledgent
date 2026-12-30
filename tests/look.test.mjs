// How the app looks at a terminal: quiet until it asks, the picture first, and nothing that waits
// for a window that is slow or gone.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { eachLine } from './program.mjs'
import { rows, show, terminal } from './screen.mjs'

const program = path.resolve('dist/fledgent-term' + (process.platform === 'win32' ? '.exe' : ''))
/** Says what it hears. `fill` writes a lot, and then a file that says so. */
const client = String.raw`
process.stdin.setRawMode(true)
process.stdout.write('\x1b[?2004hready\r\n', () => require('fs').writeFileSync('ready', ''))
process.stdin.on('data', (d) => {
  const [what, n] = d.toString().split(' ')
  if (what === 'bye') process.exit(5)
  if (what !== 'fill') return process.stdout.write('heard ' + what + '\r\n')
  const line = (i) => '\x1b[32mline ' + i + '\x1b[m ' + 'x'.repeat(60) + '\r\n'
  process.stdout.write(Array.from({ length: +n }, (_, i) => line(i)).join('') + 'filled\r\n', () =>
    require('fs').writeFileSync('filled', ''),
  )
})`

async function world(t) {
  const cwd = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'fl-look-test-')))
  fs.writeFileSync(path.join(cwd, 'client.js'), client)
  const child = spawn(program, [], { cwd, stdio: ['pipe', 'pipe', 'inherit'] })
  const run = [process.execPath, 'client.js']
  const words = { key: 'the-key', proof: 'the-proof' }
  child.stdin.end(JSON.stringify({ run, cwd, cols: 80, rows: 24, ...words, bound: true }) + '\n')
  const [line] = await once(createInterface({ input: child.stdout }), 'line')
  const { port, v } = JSON.parse(line)
  // Before that the terminal itself would show what is typed.
  while (!fs.existsSync(path.join(cwd, 'ready'))) await sleep(20)
  const open = []
  t.after(async () => {
    open.forEach((socket) => socket.destroy())
    if (child.exitCode === null) {
      child.kill()
      await once(child, 'exit')
    }
    await fs.promises.rm(cwd, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 })
  })
  return {
    v,
    filled: path.join(cwd, 'filled'),
    /** A window. `heard` has all that it was told, `until` waits for something in it. */
    window(greeting) {
      const socket = connect({ port, host: '127.0.0.1' })
      open.push(socket)
      const heard = [],
        closed = once(socket, 'close')
      let bytes = 0
      socket.on('error', () => {})
      socket.on('data', (part) => (bytes += part.length))
      eachLine(socket, (line) => heard.push(JSON.parse(line)))
      socket.write(greeting + '\n')
      return {
        socket,
        heard,
        closed,
        bytes: () => bytes,
        say: (what) => socket.write(JSON.stringify(what) + '\n'),
        text: () => heard.map((x) => x.data ?? '').join(''),
        async until(fits, seconds = 8) {
          for (let i = 0; i < seconds * 40; i++) {
            const found = heard.find(fits)
            if (found) return found
            await sleep(25)
          }
          assert.fail('never came: ' + JSON.stringify(heard).slice(-2000))
        },
      }
    },
  }
}
const drawn = (screen) => {
  const t = terminal(80, 24)
  show(t, screen)
  return t
}

test(
  'a window gets the picture when it looks, and then everything new',
  { timeout: 20000 },
  async (t) => {
    const w = await world(t)
    assert.equal(w.v, 2)
    const one = w.window('the-key 2'),
      two = w.window('the-key 2'),
      stranger = w.window('another-key 2')
    await one.until((x) => x.proof === 'the-proof')
    await stranger.closed
    assert.deepEqual(stranger.heard, [])
    one.say({ write: 'a' })
    await sleep(700)
    assert.equal(one.heard.length, 1, 'quiet as long as it does not look')

    one.say({ look: true })
    const { screen, gap, cols } = await one.until((x) => 'screen' in x)
    assert.deepEqual([gap, cols], [true, 80])
    assert.deepEqual(rows(drawn(screen)).slice(0, 2), ['ready', 'heard a'])
    assert.equal(drawn(screen).modes.bracketedPasteMode, true)
    one.say({ write: 'b' })
    await one.until((x) => x.data?.includes('heard b'))
    // One that asks again while it looks has missed nothing.
    one.say({ look: true })
    assert.equal((await one.until((x) => x.gap === false)).cols, 80)

    one.say({ look: false })
    two.say({ look: true })
    await two.until((x) => 'screen' in x)
    const known = one.heard.length
    two.say({ resize: { cols: 60, rows: 20 } })
    await two.until((x) => x.cols === 60)
    two.say({ write: 'c' })
    await two.until((x) => x.data?.includes('heard c'))
    assert.equal(one.heard.length, known)

    // Each one keeps the last picture, because nobody can ask for it later.
    two.say({ write: 'bye' })
    for (const x of [one, two]) {
      assert.equal((await x.until((x) => 'exit' in x)).exit, 5)
      assert.match(x.heard.at(-2).screen, /heard c/)
      assert.equal(x.heard.at(-2).cols, 60)
    }
  },
)

test('a window that is slow holds up nobody and gets the picture', { timeout: 90000 }, async (t) => {
  const w = await world(t)
  const slow = w.window('the-key 2'),
    quick = w.window('the-key 2')
  for (const x of [slow, quick]) x.say({ look: true })
  await slow.until((x) => 'screen' in x)
  await quick.until((x) => 'screen' in x)
  slow.socket.pause()
  // Much more than a system keeps on the way. That can be some megabytes on Linux.
  quick.say({ write: 'fill 150000' })
  // A busy computer needs a while for this many lines.
  await quick.until((x) => (x.data ?? x.screen)?.includes('filled'), 40)
  assert.ok(fs.existsSync(w.filled))
  slow.socket.resume()
  const last = await slow.until((x) => (x.data ?? x.screen)?.includes('filled'), 40)
  const picture = slow.heard.findLast((x) => 'screen' in x)
  assert.equal(picture.gap, true)
  assert.ok(slow.bytes() < quick.bytes() * 0.7, 'of ' + quick.bytes() + ' bytes: ' + slow.bytes())
  assert.ok(last)
  const all = rows(drawn(picture.screen))
  assert.equal(all.length, 10024)
  slow.say({ write: 'd' })
  await slow.until((x) => x.data?.includes('heard d'))
})

test(
  'an app from before there were pictures gets everything as output',
  { timeout: 20000 },
  async (t) => {
    const w = await world(t)
    const now = w.window('the-key 2')
    now.say({ write: 'a' })
    await sleep(500)
    const old = w.window('the-key')
    await old.until((x) => x.data?.includes('heard a'))
    assert.deepEqual(old.heard.slice(0, 2), [{ proof: 'the-proof' }, { from: 0, cols: 80, rows: 24 }])
    old.say({ write: 'b' })
    await old.until((x) => x.data?.includes('heard b'))
    assert.deepEqual(rows(drawn(old.text())).slice(0, 3), ['ready', 'heard a', 'heard b'])
    old.say('stop')
    await old.until((x) => 'exit' in x)
    assert.ok(!old.heard.some((x) => 'screen' in x))
  },
)
