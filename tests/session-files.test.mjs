import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const { outputFiles } = await build({
  entryPoints: ['apps/ui/src/lib/names.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const { findFile, namesIn } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)

const root = 'C:\\Users\\sam\\Projects\\OAgent'
const mock = 'docs/ui-concepts/header-ui-mock.html'
const source = 'src/Some Files/app.ts'
const files = [
  { path: mock, external: true },
  { path: source, external: false },
  { path: 'index.ts' },
  { path: 'src/index.ts' },
]
const find = (name) => findFile(files, name, root)

test('the header mock opens from project paths, Windows paths and local file links', () => {
  for (const name of [
    mock,
    './docs/old/../ui-concepts/header-ui-mock.html',
    root + '\\docs\\ui-concepts\\header-ui-mock.html',
    '/c/Users/sam/Projects/OAgent/' + mock,
    'file:///C:/Users/sam/Projects/OAgent/' + mock,
    'C:/USERS/SAM/PROJECTS/OAGENT/' + mock.toUpperCase(),
  ]) {
    assert.deepEqual(find(name), { path: mock, line: undefined, external: true }, name)
  }
  assert.deepEqual(find('docs/ui-concepts/'), {})
  assert.equal(find('docs'), undefined)
})

test('only a unique bare name is shorthand and a path never matches by suffix', () => {
  assert.equal(find('app.ts').path, source)
  assert.equal(find('index.ts'), undefined)
  assert.equal(find('./index.ts').path, 'index.ts')
  assert.equal(find('src/index.ts').path, 'src/index.ts')
  for (const name of [
    './app.ts',
    'other/app.ts',
    'Some Files/app.ts',
    '../' + mock,
    'unrelated/' + mock,
    root + '-backup/' + mock,
    root + '/../other/' + mock,
    'D:/Users/sam/Projects/OAgent/' + mock,
    'file://other/' + mock,
    'https://example.org/' + mock,
    'https://example.org/app.ts',
    'file:///tmp/' + mock,
    '%2e%2e/' + mock,
    'file:///C:/%ZZ/' + mock,
  ]) {
    assert.equal(find(name), undefined, name)
  }
})

test('source locations and external permissions survive quotes and spaces', () => {
  for (const name of [
    source + ':23:9',
    './src/Some\\ Files/app.ts:23',
    '"src/Some Files/app.ts":23:9',
    "'src/Some Files/app.ts:23:9'.",
    'file:///C:/Users/sam/Projects/OAgent/src/Some%20Files/app.ts#L23',
    'src/Some%20Files/app.ts#L23-L25',
  ]) {
    assert.deepEqual(find(name), { path: source, line: 23, external: false }, name)
  }
})

test('absolute paths on Unix are rooted and case sensitive', () => {
  const at = (name) => findFile(files, name, '/work/shop/')
  assert.equal(at('/work/shop/' + mock).path, mock)
  assert.equal(at('file:///work/shop/' + mock).path, mock)
  assert.equal(at('/work/Shop/' + mock), undefined)
  assert.equal(at('/work/other/' + mock), undefined)
  assert.equal(at(mock.toUpperCase()), undefined)
})

test('terminal and Markdown preserve offsets of quoted and escaped paths in prose', () => {
  const escaped = 'src/Some\\ Files/app.ts:42:6'
  const text = `📄 Updated HTML mock (${mock}). See "${source}", ${escaped} and \`${source}#L7\`. Visit https://example.org/app.ts.`
  const names = namesIn(text)
  assert.deepEqual(
    names.map(({ name }) => name),
    [mock, source, escaped, source + '#L7'],
  )
  for (const { name, at } of names) {
    assert.equal(text.slice(at, at + name.length), name)
    assert.ok(find(name), name)
  }
})

test('a line after a closing quote is part of the link, filenames in URLs are not', () => {
  const quoted = '"' + source + '":57:1'
  const words = namesIn('See ' + quoted + ', https://example.org/(app.ts)?x=1,app.ts')
  assert.deepEqual(words, [{ name: quoted, at: 4 }])
  assert.equal(find(words[0].name).line, 57)
})
