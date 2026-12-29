import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { renderToStaticMarkup } from 'react-dom/server'

const { outputFiles } = await build({
  entryPoints: ['apps/ui/src/features/terminals/ansi.tsx'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const { outputLines } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)
const lines = (text) => outputLines(text).map((line) => renderToStaticMarkup(line))

test('result lines keep indentation, progress updates and blank rows', () => {
  assert.deepEqual(lines('  a\n\n\tb'), ['  a', '', '\tb'])
  assert.deepEqual(lines('start\r\n1%\r50%\r\x1b[K100%\r\nend'), ['start', '100%', 'end'])
  assert.deepEqual(lines('start\n\nend\n\x1b[0m'), ['start', '', 'end'])
  assert.deepEqual(lines('\x1b[0m'), [])
})

test('colors and emphasis continue across lines and reset independently', () => {
  const rows = lines('\x1b[1;32mYES\n\x1b[22m  more\x1b[m done\n\x1b[2;3;4;44mnote\x1b[22;23;24;49m.')
  assert.match(rows[0], /font-weight:600;color:var\(--accent\)/)
  assert.equal(rows[1], '<span style="color:var(--accent)">  more</span> done')
  assert.match(
    rows[2],
    /opacity:0.6;font-style:italic;text-decoration:underline;background-color:var\(--term-blue\)">note<\/span>\./,
  )
})

test('color parameters do not become separate style instructions', () => {
  assert.deepEqual(lines('\x1b[38;5;196;48;5;233mred'), [
    '<span style="color:rgb(255,0,0);background-color:rgb(18,18,18)">red</span>',
  ])
  assert.deepEqual(lines('\x1b[38;5;9mred\x1b[39;48;2;1;2;3mabc'), [
    '<span style="color:var(--danger)">red</span><span style="background-color:rgb(1,2,3)">abc</span>',
  ])
})

test('terminal control strings disappear and the label of a link stays plain text', () => {
  const title = '\x1b]0;title\x07\x1b[?25l'
  const link = '\x1b]8;;https://example.org\x1b\\<b>name</b>\x1b]8;;\x1b\\'
  assert.deepEqual(lines(title + link + '\x1b[?25h'), ['&lt;b&gt;name&lt;/b&gt;'])
  assert.deepEqual(lines('a\x1b]unterminated'), ['a'])
})
