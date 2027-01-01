// The window paints the frame of the app by itself until its page is drawn. Both have to agree on it,
// or something moves or changes its color when the page takes over.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { build } from 'esbuild'

const opening = fs.readFileSync('apps/desktop/src-tauri/src/opening.rs', 'utf8')
const styles = (name) => fs.readFileSync(`apps/ui/src/styles/${name}.css`, 'utf8')
const find = (text, what) => {
  const found = what.exec(text)
  assert.ok(found, String(what))
  return found.slice(1)
}
// Before the first test: one that is registered after a wait is left out by `--test-force-exit`.
const { outputFiles } = await build({
  stdin: {
    contents: "import { showTheme } from './store'; showTheme()",
    resolveDir: 'apps/ui/src/theme',
  },
  ...{ bundle: true, format: 'iife', write: false },
})

test('the window paints the frame where the page has it', () => {
  const css = styles('shell'),
    of = (rule, what) => Number(find(css, new RegExp(`\\n\\.${rule} {[^}]*?\\n  ${what}`))[0])
  const own = (name) => Number(find(opening, new RegExp(`const ${name}: f32 = ([\\d.]+);`))[0])
  assert.equal(own('SIDE'), of('sidePanel', 'width: (\\d+)px;'))
  assert.equal(own('BAR'), of('windowBar', 'flex: 0 0 (\\d+)px;'))
  assert.equal(own('GAP'), of('stage', 'margin: \\d+px (\\d+)px \\1px 0;'))
  assert.equal(own('ROUND'), of('stage', 'border-radius: (\\d+)px;'))
})
test('the window knows the colors of Graphite', () => {
  const css = styles('theme')
  for (const name of ['nav', 'bg']) {
    const [color] = find(css, new RegExp(`\\n  --${name}: #(\\w{6});`))
    const parts = find(
      opening,
      new RegExp(`\\b${name}: Color\\(0x(\\w\\w), 0x(\\w\\w), 0x(\\w\\w), 255\\)`),
    )
    assert.equal(parts.join(''), color)
  }
})

/** What the window hears from a page with this saved theme. */
function told(choice) {
  const said = [],
    page = {
      document: {
        cookie: '',
        documentElement: { dataset: {}, style: { setProperty() {}, removeProperty() {} } },
      },
      localStorage: { getItem: (key) => (key === 'ra_theme' ? choice : null), setItem() {} },
      sessionStorage: { getItem: () => null, setItem() {} },
      ...{ location: { hash: '', search: '' }, addEventListener() {} },
      matchMedia: () => ({ matches: true, addEventListener() {} }),
      __TAURI_INTERNALS__: { invoke: async (...x) => void said.push(x) },
      ...{ TextEncoder, TextDecoder, URL, setTimeout, clearTimeout },
    }
  page.window = page
  vm.runInNewContext(outputFiles[0].text, page)
  assert.equal(said.length, 1)
  assert.equal(said[0][0], 'theme')
  return JSON.parse(JSON.stringify(said[0][1])).look
}
test('the page tells the window its colors for the next start', () => {
  const paper = { nav: '#f1f2f2', bg: '#f6f7f7' }
  assert.deepEqual(told(null), { theme: 'dark', dark: {} })
  assert.deepEqual(told('paper___same'), { theme: 'light', light: paper })
  // The system can change while the app is closed.
  assert.deepEqual(told('system___same'), { theme: null, dark: {}, light: paper })
  const { theme, light } = told('own_ffffff_336699_same')
  assert.equal(theme, 'light')
  assert.match(light.nav + light.bg, /^(#[\da-f]{6}){2}$/)
})
