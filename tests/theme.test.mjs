import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'

const styles = 'apps/ui/src/styles'
const { outputFiles } = await build({
  stdin: {
    contents: "export * from './color'; export * from './palette'; export * from './presets'",
    resolveDir: 'apps/ui/src/theme',
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  write: false,
})
const { contrast, names, paletteOf, presets, schemeOf } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)

/** The colors that are written in one block of theme.css. */
const css = fs.readFileSync(path.join(styles, 'theme.css'), 'utf8')
const block = (start) => {
  const from = css.indexOf(start)
  assert.ok(from >= 0, start)
  return Object.fromEntries(
    [...css.slice(from, css.indexOf('\n}', from)).matchAll(/--([\w-]+): (#[0-9a-f]{3,8});/g)].map(
      (m) => [m[1], m[2].length === 4 ? '#' + [...m[2].slice(1)].map((x) => x + x).join('') : m[2]],
    ),
  )
}
const written = { dark: block(':root,'), light: block("[data-scheme='light'] {") }

function check(name, p, scheme) {
  const fixed = written[scheme]
  const read = (text, on, least) => {
    const found = contrast(text[1], on[1])
    assert.ok(found >= least, `${name}: ${text[0]} on ${on[0]} has ${found.toFixed(2)}, not ${least}`)
  }
  const color = (key) => [key, p[key] ?? fixed[key]]
  const places = ['bg', 'nav', 'surface', 'inset', 'shade', 'soft', 'selected'].map(color)
  for (const place of places) {
    for (const key of ['ink', 'body']) read(color(key), place, 7)
    for (const key of ['muted', 'accent']) read(color(key), place, 4.5)
  }
  for (const place of ['bg', 'nav', 'surface', 'inset', 'shade'].map(color))
    for (const key of ['level-simple', 'level-usual', 'caution', 'danger']) read(color(key), place, 4.5)
  read(color('placeholder'), color('inset'), 4.5)
  read(color('on-accent'), color('accent'), 4.5)
  read(color('on-accent'), color('accent-hi'), 4.5)
  for (const tone of ['caution', 'danger']) {
    read(color(tone), color(tone + '-soft'), 4.5)
    read(color('on-' + tone), color(tone), 4.5)
  }
}

test('text can be read in every theme', () => {
  check('graphite as written', written.dark, 'dark')
  for (const [name, pair] of Object.entries(presets)) check(name, paletteOf(pair), schemeOf(pair.base))
})
test('text can be read with any two colors', () => {
  const parts = ['00', '55', 'aa', 'ff']
  const all = parts.flatMap((r) => parts.flatMap((g) => parts.map((b) => '#' + r + g + b)))
  for (const base of all)
    for (const accent of all) check(base + ' and ' + accent, paletteOf({ base, accent }), schemeOf(base))
})
test('a theme sets every color that theme.css has for it', () => {
  const own = css.slice(css.indexOf(':root,'), css.indexOf('/* The rest only depends'))
  assert.deepEqual([...own.matchAll(/--([\w-]+):/g)].map((m) => m[1]).sort(), [...names].sort())
  const rest = Object.keys(written.dark).filter(
    (x) => !names.includes(x) && x !== 'knob' && x !== 'spark',
  )
  for (const key of rest) assert.ok(written.light[key], `--${key} has no light color`)
})
/** A color that is written out stays the same in every theme, and is lost on some of them. */
test('styles take their colors from the theme', () => {
  // Pictures, what lies on top of one, and the frame of a phone look the same in every theme.
  const pictures = ['covers.css', 'theme.css']
  const fixed = {
    'preview.css': ['#06080a', '#fff', '#ffffff17', '#0f1315d9'],
    // The paper in a folder, the name on it, and a flowerpot.
    'onboarding.css': ['#f4faf7', '#1b3a3322', '#0c2a23', '#b5794f'],
  }
  const found = fs
    .readdirSync(styles)
    .filter((file) => file.endsWith('.css') && !pictures.includes(file))
    .flatMap((file) =>
      fs
        .readFileSync(path.join(styles, file), 'utf8')
        .split('\n')
        .flatMap((line, i) =>
          line.includes('url(data:') || line.includes('mask')
            ? []
            : // The second value of a variable is for browsers that do not know it in this place.
              (
                line
                  .replace(/var\(--[\w-]+, #\w+\)/g, '')
                  .match(/#[0-9a-f]{3,8}\b|: (?:white|black)\b/gi) ?? []
              )
                .filter((color) => !fixed[file]?.includes(color))
                .map((color) => `${file}:${i + 1} ${color}`),
        ),
    )
  assert.deepEqual(found, [], 'use a variable of theme.css')
})
