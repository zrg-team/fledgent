// Only clients that exist on this computer can be chosen. One place knows which these are, lib/here.ts,
// and every list of clients asks it, whatever it looks like.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import ts from 'typescript'
import { onlyWhere, partsOf, sources } from './code.mjs'

async function load(contents) {
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: 'apps/ui/src', loader: 'tsx' },
    define: { 'navigator.languages': '["en"]' },
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    bundle: true,
    write: false,
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
}
const { clients, clientFacts, firstTexts, draw, ...core } = await load(`
  import { renderToStaticMarkup } from 'react-dom/server.edge'
  import { ClientChoice } from './components/ClientChoice'
  import { ClientPicker } from './components/ClientPicker'
  import { Audience } from './features/memory/Audience'
  import { ChooseClient } from './features/terminals/ChooseClient'
  import { firstTexts, I18nProvider } from './i18n/I18nProvider'
  export { clients, clientFacts } from '@fledgent/contracts'
  export { firstTexts }
  export * from './lib/here'
  const parts = { Audience, ChooseClient, ClientChoice, ClientPicker }
  export const draw = (name, props) => {
    const Part = parts[name]
    return renderToStaticMarkup(<I18nProvider><Part {...props} /></I18nProvider>)
  }
`)
await firstTexts()
const [one, two, three] = clients
const only = (...list) => Object.fromEntries(clients.map((c) => [c, list.includes(c)]))
const profiles = (state = 'absent') => Object.fromEntries(clients.map((c) => [c, { path: c, state }]))
/** The clients whose names stand in what was drawn, in its order. */
const shown = (html) =>
  clients
    .map((c) => [html.indexOf(clientFacts[c].name), c])
    .filter(([at]) => at >= 0)
    .sort(([a], [b]) => a - b)
    .map(([, c]) => c)

test('one place says which clients exist', () => {
  const { isHere, clientsHere, preferred, worked } = core
  assert.deepEqual(clientsHere({ available: only(three, one) }), [one, three], 'in the usual order')
  assert.deepEqual(clientsHere({ available: only() }), [])
  assert.deepEqual(clientsHere({}), clients, 'nobody has looked yet')
  assert.equal(isHere({ available: only(two) }, one), false)
  // What is chosen, and what has left something, stays in its list.
  assert.deepEqual(clientsHere({ available: only(two) }, [one, undefined]), [one, two])
  assert.deepEqual(
    worked([
      { scan: { totals: { [one]: 0, [two]: 3, [three]: 0 } } },
      { scan: { totals: { [one]: 0 } } },
    ]),
    [two],
  )
  assert.equal(preferred([two, three], one, undefined, three), three)
  assert.equal(preferred([two, three], one), two)
  assert.equal(preferred([], one), undefined)
})

test('a new session gets a client that can start', () => {
  const { startState, startable, usualClient } = core
  const a = { client: one, available: only(two, three), profiles: profiles() }
  assert.equal(startState(a, one), 'missing')
  assert.deepEqual(startable(a), [two, three])
  assert.equal(usualClient(a), two, 'the one of the project is not there')
  a.profiles[two] = { path: two, state: 'modified' }
  assert.equal(usualClient(a), three, 'one that was edited by hand needs the user first')
  a.profiles[three] = { path: three, state: 'modified' }
  assert.equal(usualClient(a), two)
  assert.equal(usualClient({ ...a, available: only() }), one, 'so that the page can say what is missing')
  assert.equal(startState({ ...a, folderGone: true }, three), 'folderGone')
})

test('every look of the picker shows only the ones that exist', () => {
  const choose = () => {}
  for (const look of ['select', 'names']) {
    const list = core.clientsHere({ available: only(one, three) })
    assert.deepEqual(
      shown(draw('ClientPicker', { look, list, client: one, choose })),
      [one, three],
      look,
    )
  }
  const logos = draw('ClientPicker', { look: 'logos', list: [one, three], client: one, choose })
  assert.equal(logos.match(/<button/g).length, 2)
  assert.match(logos, new RegExp(`aria-label="${clientFacts[three].name}"`), 'a logo has a name')
  // With one of them there is nothing to choose, and "all" of one is the same.
  for (const all of [undefined, 'All']) {
    assert.equal(draw('ClientPicker', { list: [two], client: two, all, choose }), '')
    assert.equal(draw('ClientPicker', { list: [], all, choose }), '')
  }
  const filter = draw('ClientPicker', { list: [one, two], all: 'All', choose })
  assert.match(filter, /<option value=""[^>]*>All<\/option>/)
})

test('a form offers what is installed and never what is not', () => {
  const choose = () => {}
  const form = (...list) =>
    draw('ClientChoice', { label: 'Works with', machine: { clients: only(...list) }, choose })
  assert.deepEqual(shown(form(two, three)), [two, three])
  assert.equal(form(two), '', 'the only one needs no question')
  const none = draw('ClientChoice', { machine: { clients: only() }, label: '', choose, install() {} })
  assert.deepEqual(shown(none), [])
  assert.match(none, /No client is installed.*<button.*Install one/s)
})

test('a chosen client whose program is gone stays, and says so', () => {
  const a = { available: only(two), profiles: profiles(), client: one }
  const gone = draw('ChooseClient', { a, chosen: one, choose() {} })
  assert.deepEqual(shown(gone), [one, two])
  assert.match(gone, /Not installed/)
  assert.deepEqual(shown(draw('ChooseClient', { a, chosen: two, choose() {} })), [two])
  const who = (chosen) => shown(draw('Audience', { here: [two, three], chosen, change() {} }))
  assert.deepEqual(who([two]), [two, three])
  assert.deepEqual(who([one, two]), clients, 'it knows the memory already')
})

/** Lists of all clients that are no choice: they show what was there, or ask nobody. */
const allowed = [
  ['lib/here.ts', /./, 'the one place'],
  ['lib/agent.ts', /scan\.totals|profiles\[c\]/, 'figures, and the profiles that exist'],
  ['lib/skills.ts', /cameFrom/, 'whose sessions have taught it'],
  ['components/Origin.tsx', /sessions/, 'whose sessions have taught it'],
  ['components/report/*', /./, 'figures of what was used, those without any are left out'],
  ['features/costs/UsageView.tsx', /totals\(/, 'figures for the chart'],
  ['features/storage/StorageView.tsx', /sum\(|group ===/, 'figures for the chart'],
  ['features/storage/model.ts', /packs|sessions/, 'figures, those without any are left out'],
  ['features/demand/SupplyList.tsx', /r\.origin/, 'where a server is from'],
  ['features/grown/*', /cameFrom|ids\.filter/, 'whose sessions have taught it'],
  ['features/guides/model.ts', /guide\.names|file\.clients/, 'names of files, and who reads one'],
  [
    'features/memory/model.ts',
    /list\.includes|count\[c\]|readerOf|^\[\.\.\.clients, you\]$/,
    'the order of a list that was asked, and only who has written something is shown',
  ],
  ['features/memory/MemoryDetails.tsx', /here\.includes/, 'who knows it, and who is here'],
  ['features/memory/tidy/model.ts', /./, 'whose memories there are'],
  ['features/overview/Given.tsx', /connected/, 'who reads it, and who works here'],
  ['features/overview/OneMemory.tsx', /m\.clients/, 'who knows it'],
  ['features/overview/Sources.tsx', /scan\.totals/, 'sessions that exist'],
  ['features/projects/RemoveProject.tsx', /profiles/, 'the files that are deleted'],
  [
    'features/setup/looks.ts',
    /sessions\(|m\.clients/,
    'who has worked in a folder, and who lacks a memory',
  ],
  ['features/setup/GetClient.tsx', /getFacts/, 'what can be installed when there is none'],
  ['features/tasks/Handoffs.tsx', /c === id/, 'whether an owner is a client'],
  ['features/team/model.ts', /clientFacts/, 'names that no member can have'],
  ['features/team/Team.tsx', /false/, 'nothing could be found out'],
  ['theme/clients.ts', /./, 'colors'],
].map(([file, ...rest]) => ['apps/ui/src/' + file, ...rest])

test('no list of clients forgets to ask', () => {
  const walks = new Set(['map', 'filter', 'flatMap', 'find', 'some', 'every', 'forEach', 'reduce'])
  const found = [],
    checks = []
  for (const file of sources(['apps/ui/src'], /\.tsx?$/)) {
    let own
    for (const { node, line } of partsOf(file)) {
      const { parent } = node
      // `import { clients as every }` has the name that the file uses first.
      if (ts.isImportSpecifier(parent) && (parent.propertyName ?? parent.name).text === 'clients')
        own = parent.name.text
      if (!ts.isIdentifier(node)) continue
      const whole = () => parent.parent.parent.getText().replace(/\s+/g, ' ')
      const isOwn = node.text === own && !(ts.isPropertyAccessExpression(parent) && parent.name === node)
      const walked =
        ts.isPropertyAccessExpression(parent) && walks.has(parent.name.text)
          ? whole()
          : ts.isSpreadElement(parent) || ts.isForOfStatement(parent)
            ? parent.parent.getText()
            : ''
      if (isOwn && walked) found.push({ file, line, text: walked })
      // Nobody reads the answer of the server without the two functions for it.
      if (node.text === 'available' && ts.isPropertyAccessExpression(parent) && parent.name === node)
        if (ts.isElementAccessExpression(parent.parent)) checks.push(file + ':' + line)
    }
  }
  onlyWhere(
    allowed,
    found,
    'A choice shows clientsHere(a) or useClients() and never all clients, see "Clients" in CONTRIBUTING.md',
  )
  assert.deepEqual(checks, [], 'isHere(a, c) says whether a client is there')
})
