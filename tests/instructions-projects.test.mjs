import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

// Exercise the page components with synthetic project data. No desktop, client, or saved profile.
const { outputFiles } = await build({
  stdin: {
    resolveDir: 'apps/ui/src',
    loader: 'tsx',
    contents: `
  import {renderToStaticMarkup} from 'react-dom/server.edge'
  import {firstTexts,I18nProvider} from './i18n/I18nProvider'
  import {Clients, HeaderClients, Compare} from './features/instructions/Clients'
  import {RequestPreview} from './features/instructions/RequestPreview'
  import {Review} from './features/instructions/Review'
  export {firstTexts}
  export {bookOf, splitDocument} from './features/instructions/model'
  export {clients,clientFacts,maxGuideText} from '@fledgent/contracts'
  export {names} from './lib/clients'
  export function draw(view,props){
   const Screen={Clients,HeaderClients,Compare,RequestPreview,Review}[view]
   return renderToStaticMarkup(<I18nProvider><Screen {...props}/></I18nProvider>)
  }
 `,
  },
  define: { 'navigator.languages': '["en"]' },
  platform: 'browser',
  format: 'esm',
  jsx: 'automatic',
  bundle: true,
  write: false,
  banner: {
    js: 'const window={addEventListener(){}}, document={documentElement:{style:{},dataset:{demo:"yes"}}}, location={hash:""}',
  },
})
const { firstTexts, bookOf, splitDocument, draw, clients, clientFacts, names, maxGuideText } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
await firstTexts()

const all = { claude: 3, codex: 2, opencode: 1 }
const file = (label, readers, text, kind = 'usual') => ({
  label,
  path: label,
  scope: 'project',
  clients: readers,
  text,
  kind,
  size: text.length,
})
function project({ totals = {}, policy = '', sync = {}, files = [], ...data } = {}) {
  const a = { id: 'fixture', scan: { totals }, policy: { instructions: policy }, sync }
  const book = bookOf(a, {
    files,
    without: [],
    book: { common: [], gaps: [], history: [], additions: {}, ...data },
  })
  const show = (view, props = {}) => draw(view, { book, a, ctx: { a }, ...props })
  return { book, show, preview: (initial) => show('RequestPreview', { initial }) }
}
function difference(id, first = 'Use red labels.', second = 'Use blue labels.') {
  return {
    id,
    title: first,
    area: 'instructions',
    state: 'differs',
    how: 'tell',
    without: [],
    choice: true,
    by: { newer: 0, most: 1 },
    sides: [
      { key: 'red', text: first, clients: ['claude'], places: [{ file: 'CLAUDE.md', line: 1 }] },
      {
        key: 'blue',
        text: second,
        clients: ['codex', 'opencode'],
        places: [{ file: 'AGENTS.md', line: 2 }],
      },
    ],
  }
}
const decision = (id, side = 'red') => ({ id, side, area: 'instructions' })

test('a project without sessions hides inactive files and past decisions but keeps the unified example', () => {
  const { book, show, preview } = project({
    files: [file('CLAUDE.md', ['claude'], 'Private file')],
    sync: { rule: 'newer', solved: [decision('old')] },
    gaps: [difference('old')],
  })
  assert.deepEqual(book.own, [])
  assert.deepEqual(book.files, [])
  assert.deepEqual(book.gaps, [])
  assert.equal(book.unified, '')
  assert.match(show('HeaderClients'), /No sessions in this folder/)
  assert.match(preview(), /No shared instructions yet/)
  assert.doesNotMatch(preview(), /By client|Private file|red labels/)
})
test('project Markdown remains available before the first session and a held draft cannot replace it', () => {
  const policy = '## Nội dung\n\nUse **saved** text.\n\n~~~js\nrun()\n~~~'
  const { show, book } = project({ policy, history: ['Old version'] })
  const html = show('RequestPreview', { held: true })
  assert.equal(book.unified, policy)
  assert.ok(html.includes(policy))
  assert.match(html, /last saved version/)
  assert.doesNotMatch(html, /Old version|By client/)
})

for (const [client, route] of [
  ['claude', /system prompt/],
  ['codex', /developer instructions/],
  ['opencode', /session instructions file/],
]) {
  test(
    'one active client: ' + client + ' receives the full saved Markdown without unrelated files',
    () => {
      const policy = '## Notes\n\n'.padEnd(3959, 'a') + '\n\nLast line.'
      const inactive = clients.filter((c) => c !== client)
      const { show, preview, book } = project({
        policy,
        totals: { [client]: 4 },
        files: [
          file('OTHER.md', inactive, 'Other client only'),
          file('MEMORY.md', [client], 'Private memory', 'memory'),
        ],
      })
      assert.deepEqual(book.own, [client])
      assert.equal(book.unified, policy)
      assert.ok(show('HeaderClients').includes(names[client]))
      assert.doesNotMatch(show('HeaderClients'), /aria-haspopup/)
      assert.match(show('Clients'), /4 sessions/)
      assert.match(preview(client), route)
      for (const text of [preview(), preview(client), show('Clients', { client })]) {
        assert.ok(text.includes(policy))
        assert.doesNotMatch(text, /Other client only|Private memory|OTHER.md|MEMORY.md/)
      }
    },
  )
}

test('a deliberate difference stays in the original client file even with automatic sync on', () => {
  const gap = {
    ...difference('only'),
    state: 'missing',
    without: ['codex', 'opencode'],
    safe: true,
    choice: false,
  }
  gap.sides = gap.sides.slice(0, 1)
  const { book, preview } = project({
    totals: all,
    files: [file('CLAUDE.md', ['claude'], gap.title)],
    gaps: [gap],
    sync: { rule: 'newer', left: [gap.id] },
  })
  assert.equal(book.separate.length, 1)
  assert.equal(book.waiting.length, 0)
  assert.equal(book.content, '')
  assert.match(preview('claude'), /Use red labels/)
  assert.doesNotMatch(preview('codex') + preview('opencode') + preview(), /Use red labels/)
})

test('common text appears once in Unified, while each client gets its actual file and only its own additions', () => {
  const common = Array.from({ length: 22 }, (_, i) => 'Shared paragraph ' + (i + 1) + '.')
  const gaps = Array.from({ length: 4 }, (_, i) =>
    difference(String(i), 'Chosen ' + i + '.', 'Original ' + i + '.'),
  )
  const chosen = gaps.map((g) => g.sides[0].text),
    original = gaps.map((g) => g.sides[1].text)
  const claude = file('CLAUDE.md', ['claude'], [...common, ...chosen].join('\n\n'))
  const agents = file('AGENTS.md', ['codex', 'opencode'], [...common, ...original].join('\n\n'))
  const { book, preview, show } = project({
    totals: all,
    common,
    gaps,
    files: [claude, agents],
    sync: { rule: 'newer', solved: gaps.map((g) => decision(g.id)) },
    additions: { claude: '', codex: 'Codex correction', opencode: 'OpenCode correction' },
  })
  assert.deepEqual(book.content.split('\n\n'), chosen)
  assert.deepEqual(book.unified.split('\n\n'), [...chosen, ...common])
  assert.ok(preview().includes(book.unified))
  assert.doesNotMatch(preview(), /Original |correction/)
  assert.ok(preview('claude').includes(claude.text))
  assert.doesNotMatch(preview('claude'), /correction|Original /)
  for (const client of ['codex', 'opencode']) {
    const html = preview(client)
    assert.ok(html.includes(agents.text))
    assert.ok(html.includes(names[client] + ' correction'))
    assert.doesNotMatch(html, client === 'codex' ? /OpenCode correction/ : /Codex correction/)
  }
  const comparison = show('Compare')
  assert.match(comparison, /Shared from files · 4/)
  assert.match(comparison, /Chosen 3\./)
  assert.match(comparison, /Original 3\./)
})

test('mixed decisions separate pending review, manual exceptions, scheduled choices and saved wording', () => {
  const gaps = ['saved', 'auto', 'manual', 'tie', 'unchanged'].map((id) =>
    difference(id, 'First ' + id, 'Second ' + id),
  )
  gaps[4].fate = 'leave'
  const sync = { rule: 'newer', solved: [decision('saved'), decision('obsolete')], left: ['manual'] }
  const { book } = project({ totals: all, gaps, sync, scheduled: [decision('auto', 'blue')] })
  const ids = (rows) => rows.map((g) => g.id)
  assert.deepEqual(ids(book.waiting), ['tie'])
  assert.deepEqual(ids(book.separate), ['manual', 'unchanged'])
  assert.deepEqual(ids(book.shared), ['saved', 'auto'])
  assert.equal(book.unified, 'First saved\n\nSecond auto')
  assert.equal(book.additions('claude'), 'Second auto')
  assert.equal(book.additions('codex'), 'First saved')
  assert.deepEqual(sync.left, ['manual'])
  assert.deepEqual(sync.solved, [decision('saved'), decision('obsolete')])
  const manual = project({ totals: all, gaps, sync: { ...sync, rule: undefined } }).book
  assert.deepEqual(ids(manual.waiting), ['auto', 'tie', 'unchanged'])
  assert.deepEqual(ids(manual.separate), ['manual'])
  assert.equal(manual.unified, 'First saved')
})

test('identical copies, skills and servers are excluded even when they have saved decisions', () => {
  const gaps = [
    { ...difference('same'), state: 'copies' },
    ...['skills', 'servers'].map((area) => ({ ...difference(area), area })),
  ]
  const { book } = project({
    totals: all,
    gaps,
    sync: { solved: gaps.map((g) => ({ ...decision(g.id), area: g.area })) },
  })
  assert.deepEqual(book.gaps, [])
  assert.equal(book.unified, '')
})

test('an accepted file with multiple paragraphs can be removed without losing neighbouring project text', () => {
  const passage = 'Pack the files.\n\nVerify the archive.'
  const { book } = project({
    totals: all,
    policy: '## Build',
    gaps: [{ ...difference('whole', passage), whole: 2 }],
    sync: { solved: [decision('whole')] },
  })
  assert.equal(book.content, '## Build\n\n' + passage)
  assert.deepEqual(splitDocument(book, book.content + '\n\nReport the result.'), {
    text: '## Build\n\nReport the result.',
    separate: [],
  })
  assert.deepEqual(splitDocument(book, '## Build\n\nRepack.'), {
    text: '## Build\n\nRepack.',
    separate: ['whole'],
  })
})

test('a project with authored, linked and common copies includes the same paragraph only once', () => {
  const text = 'Keep logs for a week.'
  const { book } = project({
    totals: all,
    policy: text,
    common: [text, 'Use local time.'],
    gaps: [difference('duplicate', text)],
    sync: { solved: [decision('duplicate')] },
  })
  assert.equal(book.unified, text + '\n\nUse local time.')
  assert.deepEqual(splitDocument(book, book.content), { text, separate: [] })
})

test('a file reading limit is reported only to the client it affects and in the combined preview', () => {
  const unread = {
    id: 'limit',
    area: 'instructions',
    state: 'unread',
    without: ['codex'],
    sides: [],
    title: 'AGENTS.md',
  }
  const { book, preview, show } = project({ totals: all, gaps: [unread] })
  assert.deepEqual(
    book.waiting.map((g) => g.id),
    ['limit'],
  )
  assert.match(preview(), /Incomplete preview/)
  assert.match(preview('codex'), /Incomplete preview/)
  assert.doesNotMatch(preview('claude'), /Incomplete preview/)
  assert.match(show('Compare'), /Incomplete preview/)
  assert.doesNotMatch(show('Review', { mode: 'review' }), /Use for all|Keep separate/)
})

for (const [title, text] of [
  ['a shortened file', 'x'.repeat(maxGuideText)],
  ['an unavailable import', ''],
]) {
  test(title + ' is flagged without hiding the other client files', () => {
    const { preview } = project({
      totals: all,
      files: [
        file('rules.md', ['codex'], text, 'import'),
        file('AGENTS.md', ['codex', 'opencode'], 'Build offline.'),
      ],
    })
    assert.match(preview('codex'), /Incomplete preview/)
    assert.match(preview('codex'), /Build offline\./)
    assert.doesNotMatch(preview('opencode'), /Incomplete preview|rules\.md/)
  })
}

test('a hundred unresolved differences stay out of Unified and review initially renders one page', () => {
  const gaps = Array.from({ length: 100 }, (_, i) =>
    difference(String(i), 'Use option ' + i, 'Keep option ' + i),
  )
  const { book, show } = project({ totals: all, gaps, policy: 'Read README.' })
  assert.equal(book.waiting.length, 100)
  assert.equal(book.unified, 'Read README.')
  const review = show('Review', { mode: 'review' })
  assert.equal((review.match(/class="igCard"/g) ?? []).length, 20)
  assert.match(review, /Show more/)
  assert.match(review, /Find an instruction/)
})

for (const count of [5, 12]) {
  test(count + ' active clients share a single picker and the last one has its own preview', (t) => {
    // Only extend the in-memory registry in this test bundle.
    const original = clients.length
    t.after(() => {
      for (const id of clients.splice(original)) {
        delete names[id]
        delete clientFacts[id]
      }
    })
    for (let i = original; i < count; i++) {
      const id = 'sample' + i
      clients.push(id)
      names[id] = 'Sample client ' + (i + 1) + ' with a long name'
      clientFacts[id] = { ...clientFacts.codex, id, name: names[id] }
    }
    const active = clients.slice(0, count)
    const totals = Object.fromEntries(active.map((c, i) => [c, i + 1]))
    const files = active.map((c) => file(c + '.md', [c], 'Only for ' + c + '.'))
    const { book, preview, show } = project({ totals, files })
    assert.deepEqual(book.own, active)
    const header = show('HeaderClients')
    assert.equal((header.match(/aria-haspopup="dialog"/g) ?? []).length, 1)
    assert.ok(header.includes(count + ' clients'))
    const last = active.at(-1)
    assert.ok(show('Clients').includes(names[last]))
    const html = preview(last)
    assert.ok(html.includes(names[last]))
    assert.ok(html.includes('Only for ' + last + '.'))
    assert.ok(!html.includes('Only for ' + active[0] + '.'))
  })
}
