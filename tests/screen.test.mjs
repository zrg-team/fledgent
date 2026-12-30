// fledgent-term keeps the picture of a terminal, and the app draws it. It has to be the same as if
// the app had shown all of the output itself.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newest } from '../apps/ui/src/lib/picture.ts'
import { noise } from './noise.mjs'
import { hides, rows, show, sketches, state, terminal } from './screen.mjs'

const plain = { cols: 80, rows: 24, windows: false }
/**
 * Shows the same to both, draws the picture on an empty terminal and goes on with it. Returns
 * nothing for a terminal that cannot be compared.
 */
async function compare(sketch, { cols, rows, windows, shown, later = [] }) {
  const real = terminal(cols, rows, windows)
  for (const part of shown) {
    show(real, part)
    if (typeof part !== 'string' && hides(real)) return
  }
  if (hides(real)) return
  const { screen } = await sketch(cols, rows, windows, shown)
  const drawn = terminal(real.cols, real.rows, windows)
  show(drawn, screen)
  const about = () => JSON.stringify({ cols, rows, windows, shown, later, screen }).slice(0, 5000)
  assert.deepEqual(state(drawn), state(real), about())
  for (const part of later) {
    for (const t of [real, drawn]) show(t, part)
    if (hides(real)) break
    assert.deepEqual(state(drawn), state(real), 'later: ' + about())
  }
  return { screen, real, drawn }
}

for (const sizes of [false, true])
  test('random output looks the same' + (sizes ? ' with new sizes' : ''), async (t) => {
    const sketch = sketches(t)
    let compared = 0
    for (let seed = 1; seed <= 1000; seed++) if (await compare(sketch, noise(seed, sizes))) compared++
    assert.ok(compared > 500, String(compared))
  })

test('every letter takes as many columns as in the app', async (t) => {
  const sketch = sketches(t)
  const codes = [...Array(0x20000).keys(), ...Array.from({ length: 0x200 }, (_, i) => 0xe0000 + i)]
  const letters = codes.filter((c) => c > 0x9f && (c < 0xd800 || c > 0xdfff))
  for (let i = 0; i < letters.length; i += 6000) {
    const text = letters.slice(i, i + 6000).map((c) => 'a' + String.fromCodePoint(c) + '|')
    await compare(sketch, { cols: 200, rows: 100, windows: false, shown: [text.join('')] })
  }
})

test('what a client has switched on is still on after a long time', async (t) => {
  const sketch = sketches(t)
  const start = '\x1b[?1049h\x1b[?2004h\x1b[?1004h\x1b[?1000h\x1b[?1002h\x1b[?1006h\x1b[?25l\x1b[2J'
  const frame = (n) =>
    `\x1b[H\x1b[38;5;208m● Step ${n}\x1b[m\x1b[K\r\n\x1b[2m${'─'.repeat(80)}\x1b[m\r\n` +
    `  \x1b]8;;file:///a.ts\x07a.ts\x1b]8;;\x07 \x1b[48;2;40;60;40m+ xin chào 👋\x1b[m\x1b[K\r\n`
  const shown = [start, Array.from({ length: 8000 }, (_, n) => frame(n)).join('')]
  const { screen, drawn } = await compare(sketch, { ...plain, shown, later: [frame(1), '\x1b[?1049l'] })
  assert.ok(shown[1].length > 1e6)
  assert.ok(screen.length < 2000, String(screen.length))
  assert.equal(drawn.modes.bracketedPasteMode, true)
  assert.equal(drawn.modes.mouseTrackingMode, 'drag')
})

test('the end of a long picture has the same screen and the same rows above it', async (t) => {
  const sketch = sketches(t)
  const line = (_, n) =>
    n % 9
      ? `\x1b[3${n % 8}mline ${n}\x1b[m \x1b[48;5;${n % 200}mof what was said\x1b[K\x1b[m ✓\r\n`
      : `\x1b]8;;file:///${n}.ts\x07${'long '.repeat(30)}\x1b]8;;\x07\r\n`
  const said = Array.from({ length: 4000 }, line).join('')
  const foot = '\x1b[?2004h\x1b[?1004h> \x1b[7m \x1b[m\r\n\x1b[2mhint\x1b[m\x1b[1A\r\x1b[2C'
  const page = '\x1b[?1049h\x1b[H\x1b[Jsecond page\r\n\x1b[4;1Hand its end'
  for (const windows of [false, true])
    for (const shown of [said + foot, '\x1b]4;1;#ff0000\x07' + said + foot, said + foot + page]) {
      const { screen } = await sketch(80, 24, windows, [shown])
      const [all, end] = [screen, newest(screen, 24)].map((picture) => {
        const drawn = terminal(80, 24, windows)
        show(drawn, picture)
        return { ...state(drawn), rows: rows(drawn) }
      })
      assert.ok(newest(screen, 24).length < screen.length / 20)
      assert.ok(end.rows.length > 48 || shown.endsWith(page))
      assert.deepEqual(end.rows, all.rows.slice(-end.rows.length))
      assert.equal(newest(screen, 24).includes('\x1b]4;1;'), shown.startsWith('\x1b]4'))
    }
  assert.equal(newest('short\r\n', 24), 'short\r\n')
})

test('the rows above the screen are kept, the oldest ones go', async (t) => {
  const sketch = sketches(t)
  const line = (_, n) => `\x1b[3${n % 8}mline ${n}\x1b[m of what was said before ✓\r\n`
  const shown = [Array.from({ length: 12000 }, line).join('')]
  const { real, drawn } = await compare(sketch, {
    ...plain,
    shown,
    later: ['\x1b[2A', [60, 30]],
  })
  assert.equal(rows(drawn)[0], rows(real)[0])
  // Long rows are kept up to a limit for all of them together.
  const long = Array.from({ length: 9000 }, (_, n) => n + ' ' + 'x'.repeat(400) + '\r\n').join('')
  const { screen } = await sketch(500, 24, false, [long])
  assert.ok(screen.length < 1.2e6, String(screen.length))
  const last = rows(terminalWith(500, screen))
  assert.match(last.at(-2), /^8999 x/)
  assert.ok(last.length > 2000)
})
function terminalWith(cols, screen) {
  const t = terminal(cols, 24)
  show(t, screen)
  return t
}

test('rare sequences do what they do in the app', async (t) => {
  const sketch = sketches(t)
  const full = Array.from({ length: 23 }, (_, n) => 'row ' + n).join('\r\n')
  for (const [name, text] of Object.entries({
    'erase above': full + '\x1b[5;3H\x1b[42m\x1b[1J',
    'erase the rows above the screen': full.repeat(3) + '\x1b[3J',
    'a letter in two parts': 'a\u0302'.repeat(90) + '\u0301',
    'a row that is just full': 'x'.repeat(80),
    'signs that end a line elsewhere': 'a\u2028b\u2029c\x85d',
    'two signs for one sequence': '\x9b31mred\x9b0m',
  }))
    assert.ok(await compare(sketch, { ...plain, shown: [text], later: [' and more'] }), name)
  // A sequence that has not ended is not part of the picture. The rest of it comes with the output.
  for (const text of ['one\x1b]0;title', 'one\x1b[38;5'])
    assert.ok(await compare(sketch, { ...plain, shown: [text] }), text)
})

test('no output can break the picture', async (t) => {
  const sketch = sketches(t)
  let n = 7
  const next = (most) => (n = (n * 48271) % 2147483647) % most
  const signs = [
    ...'\x1b\x1b\x1b[[[;;?>!0123456789HJKmrhlqbABCDLMPSTX@Z78c#(]\\\x07\n\r\t\x9b\x90 aé漢😀\u0301',
  ]
  for (let i = 0; i < 400; i++) {
    const shown = Array.from({ length: 6 }, () =>
      next(4)
        ? Array.from({ length: next(400) }, () => signs[next(signs.length)]).join('')
        : [next(40), next(12)],
    )
    const { screen } = await sketch(1 + next(30), 1 + next(10), !next(2), shown)
    assert.equal(typeof screen, 'string', JSON.stringify(shown))
  }
})
