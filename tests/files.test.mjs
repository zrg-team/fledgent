import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { build } from 'esbuild'
import { Text } from '@codemirror/state'
import { home } from './home.mjs'

async function load(name) {
  const { outputFiles } = await build({
    entryPoints: ['apps/ui/src/features/files/' + name + '.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
}

test('Markdown navigation keeps the heading and opens only a file in this project', async () => {
  const { projectLink } = await load('link')
  const origin = 'http://127.0.0.1:1234'
  const follow = (path) => projectLink(origin, origin + path)
  assert.deepEqual(follow('/__fledgent/view/docs/Guide%20A.md#overview'), {
    path: 'docs/Guide A.md',
    previewHash: '#overview',
  })
  assert.deepEqual(follow('/__fledgent/view/LICENSE'), { path: 'LICENSE', previewHash: '' })
  assert.deepEqual(follow('/docs/page.html#top'), { path: 'docs/page.html', previewHash: '#top' })
  for (const invalid of [
    'https://example.org/file.md',
    origin + '5/file.md',
    origin + '/__fledgent/review.js',
    origin + '/__fledgent/view/.env',
    origin + '/__fledgent/view/a%2f..%2fprivate',
    origin + '/a%5cb',
    origin + '/%zz',
    1,
  ])
    assert.equal(projectLink(origin, invalid), undefined)
})

test('undo clears the modified mark and a save only writes the requested snapshot', async () => {
  const { editsFor, hasEdits } = await load('edits')
  const file = { path: 'a.ts', source: { text: 'one', revision: '0' } }
  const writes = []
  const gate = Promise.withResolvers()
  const write = async (id, path, revision, text) => {
    writes.push({ id, path, revision, text })
    await gate.promise
    return { revision: String(writes.length), stamp: String(writes.length), size: text.length }
  }
  const edits = editsFor('a', write)
  const one = Text.of(['one']),
    two = Text.of(['one', 'two']),
    three = Text.of(['three'])
  const change = (before, after) => edits.change(file, before, after, '\r\n')
  change(one, two)
  assert.equal(edits, editsFor('a', write))
  assert.equal(editsFor('b', write).size, 0)
  change(two, Text.of(['one']))
  assert.equal(hasEdits(), false)
  change(one, two)
  const saving = edits.save(file.path)
  change(two, three)
  void edits.save(file.path)
  change(three, one)
  gate.resolve()
  await saving
  assert.deepEqual(writes, [
    { id: 'a', path: 'a.ts', revision: '0', text: 'one\r\ntwo' },
    { id: 'a', path: 'a.ts', revision: '1', text: 'three' },
  ])
  assert.equal(edits.get(file.path).doc, one)
  assert.equal(edits.get(file.path).file.source.revision, '2')
  change(one, three)
  assert.equal(hasEdits(), false)
})

test('a rejected save keeps the unsaved document and its original revision', async () => {
  const { editsFor } = await load('edits')
  const edits = editsFor('conflict', async () => {
    throw Error('fileChanged')
  })
  const file = { path: 'a.ts', source: { text: 'first', revision: '1' } }
  const doc = Text.of(['changed'])
  edits.change(file, Text.of(['first']), doc, '\n')
  await assert.rejects(edits.save(file.path), /fileChanged/)
  assert.equal(edits.get(file.path).doc, doc)
  assert.equal(edits.get(file.path).file, file)
  edits.discard(file.path)
  assert.equal(edits.size, 0)
})

test('the tree indexes expanded ranges, independent of sibling count or depth', async () => {
  const { Branch, outline, Tree } = await load('tree')
  const root = new Branch('')
  root.count = 1_000_000
  root.folders = 1
  let dir = root
  for (let i = 0; i < 5000; i++) {
    const child = new Branch('child')
    child.count = 2
    dir.children.set(0, child)
    dir = child
  }
  const flat = outline(root)
  assert.equal(flat.length, 1_010_000)
  assert.equal(flat.row(5000).dir, dir)
  assert.equal(flat.row(5001).index, 1)
  assert.equal(flat.row(flat.length - 1).index, 999_999)
  assert.equal(flat.row(flat.length - 1).dir, root)

  const reads = []
  const tree = new Tree(async (path) => {
    reads.push(path)
    return path === ''
      ? { total: 5200, folders: 2049, names: ['src'], index: 2048, from: 2048, stamp: '1' }
      : { total: 2, folders: 0, names: ['a', 'b'], index: 1, from: 0, stamp: '2' }
  })
  const at = await tree.reveal('src/b')
  assert.deepEqual(reads, ['', 'src'])
  assert.equal(at, 2050)
  assert.equal(tree.visible.row(at).path, 'src/b')
  tree.collapse()
  assert.equal(tree.visible.length, 5200)
})

test('Files shows dotfiles and edits text in hidden folders without serving it in previews', async (t) => {
  const w = await home(t)
  const id = w.init('project')
  const path = '.tasks/t-052.md'
  const file = w.put('project/' + path, '# Task')
  w.put('project/.tasks/.settings', 'local')
  w.put('project/.tasks/image.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  w.put('project/.env', 'secret')
  w.put('project/src/main.ts', '')
  w.start()
  const list = (path, from = 0, around) => w.ask({ op: 'filesList', id, path, from, around })
  const root = await list('')
  assert.deepEqual(root.names, ['.tasks', 'src', '.env'])
  assert.equal(root.folders, 2)
  assert.deepEqual((await list('.tasks')).names, ['.settings', 'image.png', 't-052.md'])
  const { Tree } = await load('tree')
  const tree = new Tree(list)
  const row = await tree.reveal(path)
  assert.equal(tree.visible.row(row).path, path)
  const open = (path) => w.ask({ op: 'filesOpen', id, path })
  assert.equal((await open('.env')).source.text, 'secret')
  assert.equal((await open('.tasks/.settings')).source.text, 'local')
  assert.equal((await open('.tasks/image.png')).kind, 'file')
  const task = await open(path)
  assert.equal(task.kind, 'code')
  assert.equal(task.source.text, '# Task')
  assert.equal((await w.reply({ op: 'previewOpen', id, path })).ok, false)
  const check = { op: 'filesChanges', id, items: [{ path, stamp: task.stamp }] }
  assert.deepEqual(await w.ask(check), [])
  await w.ask({ op: 'filesSave', id, path, revision: task.source.revision, text: '# Updated' })
  assert.equal(fs.readFileSync(file, 'utf8'), '# Updated')
  assert.deepEqual(await w.ask(check), [path])
})

test('only project children are listed and UTF-8 edits never replace a conflicting version', async (t) => {
  const w = await home(t)
  const id = w.init('project')
  const path = 'src/app.ts'
  const old = '\ufeffconst x = 1\r\n'
  const file = w.put('project/' + path, old)
  w.put('project/image.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  w.put('project/view.html', '<h1>Hi</h1>')
  w.put('project/readme.md', '# Readme')
  w.put('project/data.bin', Buffer.from([0, 1, 2]))
  w.put('outside/no.txt', 'outside')
  fs.symlinkSync(w.dir('outside'), w.base + '/project/escape', 'junction')
  w.start()
  const list = await w.ask({ op: 'filesList', id, path: '', from: 0 })
  assert.deepEqual(list.names, ['src', 'data.bin', 'image.png', 'readme.md', 'view.html'])
  assert.equal(list.folders, 1)
  const open = (path) => w.ask({ op: 'filesOpen', id, path })
  const a = await open(path)
  assert.equal(a.kind, 'code')
  assert.equal(a.source.text, old.slice(1))
  assert.equal((await open('image.png')).kind, 'picture')
  assert.equal((await open('data.bin')).source, undefined)
  assert.equal((await open('view.html')).kind, 'page')
  assert.equal((await open('readme.md')).kind, 'text')
  for (const bad of [
    '../outside/no.txt',
    'escape/no.txt',
    'src/./app.ts',
    'src//app.ts',
    'src/app.ts::$DATA',
    '/src/app.ts',
    'src/../readme.md',
    'src\\app.ts',
  ]) {
    const rejected = await w.reply({ op: 'filesOpen', id, path: bad })
    assert.equal(rejected.ok, false, bad)
  }
  const check = { op: 'filesChanges', id, items: [{ path, stamp: a.stamp }] }
  assert.deepEqual(await w.ask(check), [])
  const save = { op: 'filesSave', id, path, revision: a.source.revision, text: 'const x = 1024\r\n' }
  const next = await w.ask(save)
  assert.deepEqual(await w.ask(check), [path])
  assert.equal(fs.readFileSync(file, 'utf8'), '\ufeff' + save.text)
  assert.equal((await open(path)).source.revision, next.revision)
  fs.writeFileSync(file, 'const x = 1025\r\n')
  assert.equal((await w.reply({ ...save, revision: next.revision })).message.code, 'fileChanged')
  assert.equal(fs.readFileSync(file, 'utf8'), 'const x = 1025\r\n')
  assert.equal((await w.reply({ ...save, path: 'escape/no.txt' })).ok, false)
  assert.equal((await w.reply({ ...save, text: '\0' })).ok, false)
})

test('a million lines and a giant Unicode line are read in bounded windows', async (t) => {
  const w = await home(t)
  const id = w.init('logs')
  const path = '.logs/large.log'
  const giant = '字'.repeat(240_000)
  w.put('logs/' + path, giant + '\r\n' + 'message 1\r\n'.repeat(1_000_000) + 'last')
  w.start()
  const file = await w.ask({ op: 'filesOpen', id, path })
  assert.deepEqual(file.source, { paged: true })
  const read = (more) => w.ask({ op: 'filesLines', id, path, stamp: file.stamp, ...more })
  const first = await read({ from: 0 })
  assert.equal(first.done, false)
  assert.equal(first.lines.length, 128)
  assert.equal(first.lines[0][0], 1)
  assert.equal(first.lines[1][0], 0)
  const second = await read({ from: 128 })
  assert.equal(
    [...first.lines, ...second.lines]
      .filter(([n]) => n <= 1)
      .map(([, s]) => s)
      .join(''),
    giant,
  )
  let result = second
  while (!result.done) result = await read({})
  const target = await read({ line: 1_000_001 })
  assert.equal(target.row, result.rows - 2)
  const end = await read({ from: target.row })
  assert.deepEqual(end.lines, [
    [1_000_001, 'message 1'],
    [1_000_002, 'last'],
  ])
  const midway = await read({ from: 500_000 })
  assert.equal(midway.lines.length, 128)
  assert.equal(midway.lines[0][1], 'message 1')
  w.put('logs/' + path, 'replaced')
  const stale = await w.reply({ op: 'filesLines', id, path, stamp: file.stamp, from: 0 })
  assert.equal(stale.message.code, 'fileChanged')
})

test('tree actions keep nested dotfiles, refuse collisions and never copy links or leave the project', async (t) => {
  const w = await home(t)
  const id = w.init('project')
  const outside = w.put('outside/data', 'outside')
  fs.symlinkSync(w.dir('outside'), w.base + '/project/link', 'junction')
  w.start()
  const manage = (action, path, target) => w.ask({ op: 'filesManage', id, action, path, target })
  const blocked = async (action, path, target) =>
    assert.equal(
      (await w.reply({ op: 'filesManage', id, action, path, target })).ok,
      false,
      action + ' ' + path,
    )
  assert.deepEqual(await w.ask({ op: 'filesStatus', id }), [])
  await manage('newFolder', '.notes')
  await manage('newFile', '.notes/.test')
  w.put('project/.notes/.test', 'one')
  await manage('copy', '.notes', 'notes copy')
  await manage('move', 'notes copy/.test', 'notes copy/renamed.txt')
  await manage('move', 'notes copy', '.notes/archive')
  assert.equal(fs.readFileSync(w.base + '/project/.notes/archive/renamed.txt', 'utf8'), 'one')
  await blocked('newFile', '.notes/.test')
  await blocked('move', '.notes/.test', '.notes/archive/renamed.txt')
  await blocked('copy', '.notes', '.notes/child')
  await blocked('move', '.notes', '.notes/archive/child')
  await blocked('copy', '.notes/.test', 'link/file')
  await blocked('newFolder', '../outside/new')
  await blocked('newFile', 'link/file')
  await blocked('newFile', '/.secret')
  await blocked('trash', '')
  await blocked('trash', 'link/data')
  fs.symlinkSync(w.dir('outside'), w.base + '/project/.notes/link', 'junction')
  await blocked('copy', '.notes', 'partial')
  assert.equal(fs.existsSync(w.base + '/project/partial'), false)
  assert.equal(fs.readFileSync(outside, 'utf8'), 'outside')
  assert.equal(fs.readFileSync(w.base + '/project/.notes/.test', 'utf8'), 'one')
})

test('folder badges pick the most important change and ignored folders dim their children', async () => {
  const { fileMarks } = await load('status')
  const mark = fileMarks([
    ['.cache', 'ignored'],
    ['docs/new.txt', 'untracked'],
    ['docs/guide/topic.md', 'modified'],
    ['docs/guide/other', 'added'],
    ['a/b', 'conflict'],
  ])
  assert.equal(mark('docs'), 'modified')
  assert.equal(mark('docs/guide'), 'modified')
  assert.equal(mark('docs/guide/other'), 'added')
  assert.equal(mark('docs/guide/clean'), undefined)
  assert.equal(mark('.cache/sub/file'), 'ignored')
  assert.equal(mark('a'), 'conflict')
})
