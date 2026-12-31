// The search of the app: files by name and by text, in one project or in all, and names of any kind.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { age, home } from './home.mjs'

test(
  'files are found by their name and their text, in one project or in all',
  { timeout: 60000 },
  async (t) => {
    const w = await home(t)
    const shop = w.init('shop'),
      blog = w.init('blog')
    w.put('shop/.gitignore', 'build/\n')
    w.put(
      'shop/src/PriceList.tsx',
      '// The sum of a basket\nexport function priceList() {\n  return 1\n}\n',
    )
    w.put('shop/src/basket.ts', "import { priceList } from './PriceList'\nconst sum = priceList()\n")
    w.put('shop/build/PriceList.js', 'function priceList() {}\n')
    w.put('shop/node_modules/x/PriceList.js', 'function priceList() {}\n')
    w.put('shop/.env', 'PRICE_LIST=secret\n')
    w.put('blog/posts/price-list.md', '# Sửa bảng giá\n\nThe price list of the shop.\n')
    for (const file of ['shop/src/PriceList.tsx', 'blog/posts/price-list.md'])
      age(w.base + '/' + file, 2)
    w.start()

    /** A project that is read for the first time can have more in a moment. */
    async function look(op, text, project) {
      for (;;) {
        const found = await w.ask({ op, text, project, count: 20 })
        if (!found.reading) return found
      }
    }
    const paths = async (...q) => (await look(...q)).list.map((x) => x.path)

    assert.deepEqual(await paths('findFiles', 'pricelist', shop), ['src/PriceList.tsx'])
    assert.deepEqual(await paths('findFiles', 'prlist', shop), ['src/PriceList.tsx'], 'a short form')
    assert.deepEqual(await paths('findFiles', 'pircelist', shop), ['src/PriceList.tsx'], 'a typo')
    const all = await look('findFiles', 'price list')
    assert.deepEqual(new Set(all.list.map((x) => x.project)), new Set([shop, blog]))
    const [{ path, marks, kind }] = (await look('findFiles', 'pricelist', shop)).list
    assert.equal(marks.map(([a, b]) => path.slice(a, b)).join(''), 'PriceList')
    assert.equal(kind, 'code')
    assert.equal((await paths('findFiles', '', shop))[0], 'src/basket.ts', 'without a word, the newest')

    const lines = await look('findLines', 'pricelist', shop)
    // Where it is made comes first, although the other file is newer.
    assert.deepEqual([lines.list[0].path, lines.list[0].places[0].line], ['src/PriceList.tsx', 2])
    assert.deepEqual([lines.list.length, lines.list[1].path], [2, 'src/basket.ts'])
    // Accents do not matter, and the marks are places in the text as the page has it.
    const [post] = (await look('findLines', 'bang gia')).list
    assert.deepEqual([post.project, post.places[0].line], [blog, 1])
    const { text, marks: places } = post.places[0]
    assert.deepEqual(
      places.map(([a, b]) => text.slice(a, b)),
      ['bảng', 'giá'],
    )
    // What git leaves out can be a key, and nobody sees it here.
    assert.deepEqual(await paths('findLines', 'secret'), [])

    // A new file is found by its text at once, and by its name a moment later.
    w.put('shop/src/coupon.ts', 'export const coupon = 5\n')
    for (const end = Date.now() + 20000; Date.now() < end; ) {
      if ((await paths('findFiles', 'coupon', shop)).length) break
      await new Promise((done) => setTimeout(done, 200))
    }
    assert.deepEqual(await paths('findLines', 'coupon', shop), ['src/coupon.ts'])
  },
)

test('names come back in the order of their fit', { timeout: 60000 }, async (t) => {
  const w = await home(t)
  w.start()
  const names = [
    { text: 'Fix the footer', note: 'notes-app · Ended' },
    { text: 'notes-app', note: 'C:/work/notes-app' },
    { text: 'Cài đặt dự án' },
    { text: 'Phiên', also: 'terminal, trò chuyện' },
  ]
  const find = (text) => w.ask({ op: 'findNames', text, names, count: 5 })
  assert.deepEqual(
    (await find('notes')).map((x) => x.at),
    [1, 0],
  )
  const [{ at, marks }] = await find('cai dat')
  assert.equal(at, 2)
  assert.deepEqual(
    marks.map(([a, b]) => names[at].text.slice(a, b)),
    ['Cài', 'đặt'],
  )
  assert.deepEqual(await find('zzz'), [])
  // By another word for it, which the user does not see.
  assert.deepEqual(
    (await find('terminal')).map((x) => [x.at, x.marks]),
    [[3, []]],
  )
  const { ok } = await w.reply({ op: 'findNames', text: 'a', names, count: 0 })
  assert.equal(ok, false, 'a question that nobody can answer')
})

test('Running finds a node by its own details and its related app, session and branch', async (t) => {
  const w = await home(t)
  w.start()
  const nodes = [
    { fields: { app: 'Wu' } },
    { fields: { branch: 'fix/search' } },
    { fields: { session: 'Sửa tìm kiếm', state: 'waiting' }, parents: [0, 1] },
    { fields: { file: 'src/api/SearchBar.tsx' }, parents: [0, 1, 2] },
    { fields: { task: 'Preview', port: '5173' }, parents: [0, 1, 2] },
    { fields: { app: 'VS Code' } },
    { fields: { file: 'src/api/SearchBar.tsx' }, parents: [5] },
  ]
  const find = (text) => w.ask({ op: 'findRunning', text, nodes })
  assert.deepEqual(await find('app:wu'), [0])
  assert.deepEqual(await find('app:wu branch:fix'), [2])
  assert.deepEqual(await find('state:waiting file:searchbar'), [3])
  assert.deepEqual(await find('tim kiem port:5173'), [4])
  assert.deepEqual(await find('app:code port:5173'), [])
  assert.deepEqual(await find('path:src/api'), [3, 6])
  assert.deepEqual(await find('port:517'), [])
  const invalid = await w.reply({ op: 'findRunning', text: 'wu', nodes: [{ fields: { app: 3 } }] })
  assert.equal(invalid.ok, false)
})
