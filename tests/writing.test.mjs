// The description of a task and the texts of a team member: what is typed, what it becomes and what is saved.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { roleInstructions } from '../packages/i18n/locales/en/teamRoles.ts'

const { outputFiles } = await build({
  stdin: {
    contents: `
      export { markdownOf, plainLine, readLine, readMarkdown } from './markdown'
      export { insertImages } from './images'
      export { editorState } from './typing'
      export { hasText, stylesOf, toggle } from './styles'
      export { AllSelection, TextSelection } from 'prosemirror-state'`,
    resolveDir: 'apps/ui/src/components/writing',
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'error',
})
const {
  editorState,
  markdownOf,
  readLine,
  readMarkdown,
  plainLine,
  insertImages,
  stylesOf,
  hasText,
  toggle,
  TextSelection,
  AllSelection,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))

const mac = process.platform === 'darwin'
/** An editor without a page. Text goes through the rules, and `<...>` is a key. `Mod` is Cmd on a Mac. */
function editor(text = '', line = false) {
  const view = {
    state: editorState(text, line),
    composing: false,
    dispatch: (tr) => (view.state = view.state.apply(tr)),
    endOfTextblock: () => false,
  }
  const ask = (name, ...what) => view.state.plugins.some((x) => x.props[name]?.call(x, view, ...what))
  const end = () => {
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
    return it
  }
  function key(name) {
    const parts = name.split('-'),
      last = parts.pop()
    ask('handleKeyDown', {
      key: last,
      ctrlKey: parts.includes('Ctrl') || (!mac && parts.includes('Mod')),
      metaKey: mac && parts.includes('Mod'),
      shiftKey: parts.includes('Shift'),
      altKey: parts.includes('Alt'),
    })
  }
  const it = {
    view,
    end,
    type(input) {
      for (const part of input.match(/<[\w-]+>|[^]/g)) {
        if (part.length > 1) key(part.slice(1, -1))
        else {
          const { from, to } = view.state.selection
          if (!ask('handleTextInput', from, to, part)) view.dispatch(view.state.tr.insertText(part))
        }
      }
      return it
    },
    /** Selects from the start of one text to the end of another. */
    select(first, last = first) {
      let from, to
      view.state.doc.descendants((node, pos) => {
        if (!node.isText) return
        if (from === undefined && node.text.includes(first)) from = pos + node.text.indexOf(first)
        if (node.text.includes(last)) to = pos + node.text.indexOf(last) + last.length
      })
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
      return it
    },
    use(style) {
      assert(toggle(style)(view.state, view.dispatch), style)
      view.state.doc.check()
      return it
    },
    get text() {
      view.state.doc.check()
      return markdownOf(view.state.doc, line)
    },
    get styles() {
      return [...stylesOf(view.state)].sort()
    },
  }
  return end()
}
const typed = (input, text) => editor(text).type(input).text

test('a file keeps its Markdown when somebody edits the description', () => {
  for (const text of [
    '# One\n\nText\n\n## Two\n\n### Three',
    '- a\n- b\n  ## In a list\n- c',
    '- ## First\n- b',
    '1. a\n2. b\n   - c\n     1. d\n3. e',
    '3. three\n4. four',
    '- [ ] open\n- [x] **done**\n  - [ ] below',
    'one\ntwo\\\nthree',
    '> a\n> b\n>\n> - c',
    '```ts\nconst a = "| x |"\n# no heading\n```',
    'a\n\n---\n\nb',
    '| a | b | c |\n| --- | :---: | ---: |\n| 1 | **2** | `x \\| y` |\n|  | \\| | [l](https://example.org) |',
    '- a\n\n  | x |\n  | --- |\n  | 1 |',
    '***both***, **bold *and* it**, ~~old~~, `code` and [link](https://example.org)',
    'Read [@team.ts](fledgent:file/src/team.ts) first',
    // Text that only looks like Markdown.
    '\\# a\\\n\\## b\\\n\\- c\\\n1\\. d\\\n2\\) e\\\n\\> f',
    '- \\# a\n- \\[ \\] b',
    'a\\\n\\---',
    'a\n\\===',
    'a | b\\\n\\| - | - |',
  ]) {
    assert.equal(editor(text).text, text)
    // What a reader sees is the same as what the editor shows.
    assert(readMarkdown(text).eq(editor(text).view.state.doc))
  }
  // An older file has the backslash of a line break in front of a heading.
  assert.equal(editor('- view map\\\n  ## hello').text, '- view map\n  ## hello')
  assert.equal(editor('C:\\\n\nb').text, 'C:\\\\\n\nb')
})

test('Markdown works on every line, not only at the start of a paragraph', () => {
  assert.equal(typed('- a<Enter>view map<Shift-Enter>## hello'), '- a\n- view map\n  ## hello')
  assert.equal(typed('- a<Enter>## hello<Enter>text'), '- a\n- ## hello\n- text')
  assert.equal(typed('one<Shift-Enter># two<Enter>three'), 'one\n\n# two\n\nthree')
  assert.equal(typed('one<Shift-Enter>- two<Enter>three'), 'one\n\n- two\n- three')
  assert.equal(typed('one<Shift-Enter>1. two'), 'one\n\n1. two')
  assert.equal(typed('one<Shift-Enter>> two'), 'one\n\n> two')
  assert.equal(typed('one<Shift-Enter>```js<Enter>a = 1'), 'one\n\n```js\na = 1\n```')
  assert.equal(typed('one<Enter>---<Enter>two'), 'one\n\n---\n\ntwo')
  assert.equal(typed('a<Shift-Enter>b<Shift-Enter>'), 'a\\\nb')
  // Only a line counts. A mention before the mark is text.
  assert.equal(typed(' # b', '[@a](fledgent:file/a)'), '[@a](fledgent:file/a) # b')
  // The line after it stays what it was.
  const middle = editor('one\\\ntwo\\\nthree').select('two')
  middle.view.dispatch(middle.view.state.tr.deleteSelection())
  assert.equal(middle.type('## 2').text, 'one\n\n## 2\n\nthree')
  // Backspace right after it brings the typed text back.
  assert.equal(typed('a<Shift-Enter>## <Backspace>b'), 'a\\\n\\## b')
})

test('a list takes marks that somebody types out of habit', () => {
  assert.equal(typed('- a<Enter>- b<Shift-Enter>- c'), '- a\n- b\n- c')
  assert.equal(typed('1. a<Enter>2. b'), '1. a\n2. b')
  assert.equal(typed('1) a'), '1. a')
  assert.equal(typed('- a<Enter>1. b'), '- a\n- 1. b')
  assert.equal(typed('- [ ] a<Enter>b'), '- [ ] a\n- [ ] b')
  assert.equal(typed('- [x] a<Enter>[] b'), '- [x] a\n- [ ] b')
  assert.equal(typed('[x] a'), '- [x] a')
  assert.equal(typed('- [ ] a<Enter><Backspace>b'), '- [ ] a\n- b')
  assert.equal(typed('- a<Enter>b<Tab><Enter>c<Shift-Tab>'), '- a\n  - b\n- c')
})

test('styles in a line keep mentions and other styles, and calculations stay as they are', () => {
  assert.equal(
    typed('**a** b *c* ~~d~~ `e` ***f*** __g__ _h_ i'),
    '**a** b *c* ~~d~~ `e` ***f*** **g** *h* i',
  )
  assert.equal(typed('**a *b* c** d'), '**a *b* c** d')
  assert.equal(typed('**', '**read [@a](fledgent:file/a)'), '**read [@a](fledgent:file/a)**')
  assert.equal(typed('5 * 3 * 2 snake_case_name'), '5 \\* 3 \\* 2 snake_case_name')
  assert.equal(typed('[a](https://example.org) b'), '[a](https://example.org) b')
})

test('a table can be typed and filled in with the keyboard', () => {
  const start = '| a | **b** |<Enter>| --- | --: |<Enter>'
  assert.equal(typed(start + '1<Tab>2'), '| a | **b** |\n| --- | ---: |\n| 1 | 2 |')
  assert.equal(typed('x<Shift-Enter>a | b<Shift-Enter>- | -<Enter>1').split('\n').length, 5)
  const more = editor().type(start + '1<Tab>2<Tab>3<Shift-Tab>4<Enter>5<Tab><Enter>')
  // Enter in a row that is still empty leaves the table.
  const full = '| a | **b** |\n| --- | ---: |\n| 1 | 24 |\n| 3 | 5 |'
  assert.equal(more.text, full)
  assert.equal(more.type('below').text, full + '\n\nbelow')
  assert.equal(typed('<Backspace>a', '|  |\n| --- |\n|  |'), 'a')
  // Without a line above, or with another number of columns, it is only text.
  assert.equal(typed('| --- | --- |<Enter>a'), '\\| --- | --- |\n\na')
  assert.match(typed('a<Enter>| - | - |<Enter>b'), /^a\n\n\\\| - \| - \|\n\nb$/)
})

test('a style meets only the selected lines, and goes off again', () => {
  const lines = 'one\\\ntwo\\\nthree'
  assert.equal(editor(lines).select('two').use('h2').text, 'one\n\n## two\n\nthree')
  assert.equal(editor(lines).select('two').use('h2').use('h2').text, 'one\n\ntwo\n\nthree')
  assert.equal(editor(lines).select('one', 'two').use('bullets').text, '- one\n- two\n\nthree')
  assert.equal(editor(lines).select('two', 'three').use('quote').text, 'one\n\n> two\\\n> three')
  const all = editor(lines).select('one', 'three')
  assert.deepEqual(all.styles, [])
  assert.deepEqual(all.use('numbers').styles, ['numbers'])
  assert.equal(all.text, '1. one\n2. two\n3. three')
  assert.equal(all.use('boxes').text, '- [ ] one\n- [ ] two\n- [ ] three')
  assert.deepEqual(all.styles, ['boxes'])
  assert.equal(all.use('bullets').text, '- one\n- two\n- three')
  assert.equal(all.use('bullets').text, 'one\n\ntwo\n\nthree')
  assert.equal(all.use('quote').use('quote').text, 'one\n\ntwo\n\nthree')

  const words = editor('a **b** c').select('b')
  assert.deepEqual(words.styles, ['strong'])
  assert.equal(words.use('em').use('strong').use('strike').text, 'a *~~b~~* c')
  // One item of several, and an item inside another.
  assert.equal(editor('- a\n- b\n- c').select('b').use('boxes').text, '- a\n- [ ] b\n- c')
  assert.equal(editor('- a\n  - b').select('b').use('boxes').text, '- a\n  - [ ] b')
  assert.equal(editor('- a\n- b').select('b').use('h3').text, '- a\n- ### b')
  assert.equal(editor('- a\n\nb').select('b').use('bullets').text, '- a\n- b')

  // Everything at once.
  const whole = editor('# a\n\nb')
  whole.view.dispatch(whole.view.state.tr.setSelection(new AllSelection(whole.view.state.doc)))
  assert(hasText(whole.view.state))
  assert.equal(whole.use('bullets').text, '- # a\n- b')
})

test('an image gets a line of its own, wherever the caret is', async () => {
  /** Without an ending, a file cannot be kept. With `lost`, this only turns out later. */
  function add(it, names, line = false, lost = false) {
    const files = names.map((name) => ({ name }))
    const kept = lost ? Promise.reject(Error('full')) : Promise.resolve()
    kept.catch(() => {})
    const images = { add: ({ name }) => (name.includes('.') ? { src: 'images/' + name, alt: 'Image', kept } : undefined) }
    it.view.focus = () => {}
    insertImages(it.view, files, images, line)
    return it
  }
  const img = (name) => `![Image](images/${name})`
  assert.equal(add(editor(), ['a.png']).text, img('a.png'))
  assert.equal(add(editor('- one'), ['a.png', 'b.png']).type('two').text, `- one\n  ${img('a.png')}\n  ${img('b.png')}\n  two`)
  assert.equal(add(editor('one two').select('one'), ['a.png']).text, img('a.png') + '\n two')
  assert.equal(add(editor('## One'), ['a.png']).text, '## One ' + img('a.png') + ' ')
  assert.equal(add(editor('```\na = 1\n```'), ['a.png']).text, '```\na = 1\n```\n\n' + img('a.png'))
  assert.equal(add(editor('Ship it', true), ['a.png'], true).type('now').text, 'Ship it ' + img('a.png') + ' now')
  assert.equal(add(editor('one'), ['no image']).text, 'one')
  // It is a step of its own for undo.
  const typed = add(editor('one').type(' two'), ['a.png']).type('three')
  for (const text of ['one two\n' + img('a.png'), 'one two', 'one']) {
    typed.type('<Mod-z>')
    assert.equal(typed.text, text)
  }
  // What could not be kept is taken out again.
  const lost = add(editor('one'), ['a.png', 'b.png'], false, true)
  await new Promise(setImmediate)
  assert.equal(lost.text, 'one')
  // A file keeps its images, and a list of steps shows their names.
  for (const text of ['a\n' + img('a%20b.png') + '\nb', '![](../docs/x.png "Title")', '| ' + img('a.png') + ' |\n| --- |'])
    assert.equal(editor(text).text, text)
  assert.equal(plainLine('Use **[@a.ts](fledgent:file/a.ts)** ' + img('a.png') + ' `now`'), 'Use @a.ts Image now')
})

test('styles are offered for text, and not in code', () => {
  assert.equal(hasText(editor('abc').view.state), false)
  assert.equal(hasText(editor('abc').select('b').view.state), true)
  assert.equal(hasText(editor('```\nabc\n```').select('b').view.state), false)
  const cell = editor('| a |\n| --- |\n| b |').select('b')
  assert.equal(toggle('h1')(cell.view.state), false)
  assert.equal(cell.use('strong').text, '| a |\n| --- |\n| **b** |')
})

test('a single line has the styles of words, and nothing at its start means more', () => {
  for (const text of [
    '# 1 rule',
    '1. Look first',
    '- no list',
    '> 5 files',
    '[ ] not a box',
    '| a |',
    '**Run** `npm test`',
  ]) {
    const rule = editor(text.replace('[ ]', '\\[ \\]'), true)
    assert.equal(rule.text, text.replace('[ ]', '\\[ \\]'))
    assert.equal(rule.view.state.doc.textContent, text.replace(/[*`]/g, ''))
  }
  const typedLine = (input) => editor('', true).type(input).text
  assert.equal(
    typedLine('- # 1. `npm test` is **always** green'),
    '- # 1. `npm test` is **always** green',
  )
  // Enter is the end of it. What else needs a line of its own is not there either.
  assert.equal(typedLine('one<Enter><Shift-Enter> two<Ctrl-Alt-1><Ctrl-Shift-8>'), 'one two')
  assert.equal(editor('', true).type('one two').select('two').use('strong').text, 'one **two**')
  // Text from several lines becomes one.
  assert.equal(readLine(' a\r\n  b\n\n**c** ').childCount, 1)
  assert.equal(markdownOf(readLine(' a\r\n  b\n\n**c** '), true), 'a b **c**')
})

test('the instructions that a member starts with stay as they are when somebody edits them', () => {
  const same = (text) => text.replace(/\n /g, '\n')
  for (const [role, { prompt, always }] of Object.entries(roleInstructions)) {
    assert.equal(editor(prompt).text, same(prompt), role)
    for (const rule of always) assert.equal(editor(rule, true).text, rule, role)
  }
})
