// What holds the interface together: the same parts for the same things, a name for every button, no
// styles without a use, and the small rules behind the search, the messages, the memories and the charts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'
import ts from 'typescript'

const root = 'apps/ui/src'
const files = fs
  .readdirSync(root, { recursive: true })
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => /\.tsx?$/.test(name))
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8')
async function load(name) {
  const { outputFiles } = await build({
    entryPoints: [`${root}/${name}.ts`],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
}

/** The parts of `components` with these names in their path that a file uses. */
const partsOf = (name, wanted) =>
  [...read(name).matchAll(/from '[./]+\/((?:components|features)\/[^']+)'/g)]
    .map((m) => m[1])
    .filter((x) => wanted.test(x))
    .sort()

test('the pages for skills and for servers are made of the same parts', () => {
  const shelf = /components\/(shelf\/(?!CheckList|ShelfMark)|details\/(?!Facts)|PageBar)/
  for (const [skills, servers] of [
    ['skills/Mine', 'mcp/Installed'],
    ['skills/Discover', 'mcp/Discover'],
    ['skills/SkillPanel', 'mcp/ServerPanel'],
    ['skills/SkillDetails', 'mcp/ServerDetails'],
  ]) {
    const one = partsOf(`features/${skills}.tsx`, shelf),
      two = partsOf(`features/${servers}.tsx`, shelf)
    assert.ok(one.length > 1, skills)
    assert.deepEqual(one, two, `${skills} and ${servers}`)
  }
})

test('new skills look the same, from sessions and from documents', () => {
  const at = { sessions: 'features/studio/PendingRun.tsx', documents: 'features/documents/TestBar.tsx' }
  for (const [from, name] of Object.entries(at))
    for (const part of ['ReviewBar', 'TestedBy'])
      assert.match(read(name), new RegExp(`<${part}\\b`), from)
  for (const name of ['studio/PendingRun', 'studio/DraftReview', 'studio/LiveRun', 'documents/Review'])
    assert.match(read(`features/${name}.tsx`), /<ReviewCard\b/, name)
})

/** Every element with this tag in the source, with its attributes. */
function elements(name, tag) {
  const found = [],
    source = ts.createSourceFile(name, read(name), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const visit = (node) => {
    if (ts.isJsxOpeningLikeElement(node) && node.tagName.getText() === tag) {
      const own = node.attributes.properties
      found.push({
        line: source.getLineAndCharacterOfPosition(node.pos).line + 1,
        has: (attribute) => own.some((a) => ts.isJsxAttribute(a) && a.name.getText() === attribute),
        text: (attribute) =>
          own
            .find((a) => ts.isJsxAttribute(a) && a.name.getText() === attribute)
            ?.initializer?.getText() ?? '',
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

test('a button that shows only an icon has a name and says it', () => {
  const silent = [],
    nameless = []
  for (const name of files.filter((x) => x.endsWith('.tsx')))
    for (const tag of ['button', 'a', 'summary'])
      for (const e of elements(name, tag)) {
        if (!/\biconBtn\b/.test(e.text('className'))) continue
        if (!e.has('aria-label')) nameless.push(`${name}:${e.line}`)
        if (!e.has('data-tip')) silent.push(`${name}:${e.line}`)
      }
  assert.deepEqual(nameless, [])
  // The message goes away by itself. Its cross is the only thing beside the words.
  assert.deepEqual(
    silent.filter((x) => !x.startsWith('features/notices/Toast.tsx')),
    [],
  )
})

test('every class in the styles is used', () => {
  const words = new Set(files.flatMap((name) => read(name).match(/[A-Za-z_][\w-]*/g) ?? []))
  const unused = [],
    // The terminal, the editor of a task and the icons come with classes of their own, and the marks
    // of a cover are counted.
    elsewhere = /^(xterm|ProseMirror|slider$|lucide$|m\d$)/
  for (const name of fs.readdirSync(root + '/styles').filter((x) => x.endsWith('.css'))) {
    const css = read('styles/' + name)
      .replace(/\/\*[^]*?\*\//g, '')
      .replace(/url\([^)]*\)/g, '')
    for (const [, selector] of css.matchAll(/([^{};]+)\{/g)) {
      if (selector.trim().startsWith('@')) continue
      for (const [, known] of selector.matchAll(/\.([A-Za-z_][\w-]*)/g))
        if (!words.has(known) && !elsewhere.test(known)) unused.push(`${name} .${known}`)
    }
  }
  assert.deepEqual([...new Set(unused)], [])
})

/** The rules of all stylesheets, without what is said about them. */
const rules = fs
  .readdirSync(root + '/styles')
  .filter((x) => x.endsWith('.css'))
  .map((name) => [name, read('styles/' + name).replace(/\/\*[^]*?\*\//g, '')])

/** Cuts at `at`, but not inside of brackets. */
function cut(text, at) {
  const parts = ['']
  let depth = 0
  for (const c of text) {
    if ('(['.includes(c)) depth++
    if (')]'.includes(c)) depth--
    if (!depth && at.includes(c)) parts.push('')
    else parts[parts.length - 1] += c
  }
  return parts.map((x) => x.trim()).filter(Boolean)
}
/** Without what stands in the brackets of these. */
function without(names, text) {
  const start = text.search(new RegExp(`:(?:${names})\\(`))
  if (start < 0) return text
  let end = text.indexOf('(', start)
  for (let depth = 1; depth; ) depth += { '(': 1, ')': -1 }[text[++end]] ?? 0
  return without(names, text.slice(0, start) + text.slice(end + 1))
}
/** What the browser would look for on the whole page, see "Speed and memory" in CONTRIBUTING.md. */
const slow = (selector) => {
  const parts = cut(selector, ' >+~')
  return (
    parts.slice(0, -1).some((x) => x.includes(':has(')) &&
    !/[.#[]/.test(without('not|has', parts.at(-1)))
  )
}
test('what depends on :has() is found by its class', () => {
  assert.ok(slow('.a:has(:disabled) > *') && slow('.a:has(.b) button:not([data-on])'))
  assert.ok(!slow('.a:has(> i)') && !slow('.a:has(.b) > .c') && !slow('.a > button'))
  const found = fs.readdirSync(path.join(root, 'styles')).flatMap((name) => {
    const css = fs.readFileSync(path.join(root, 'styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    return [...css.matchAll(/([^{};]+)\{/g)]
      .flatMap((m) => (m[1].trim().startsWith('@') ? [] : cut(m[1], ',')))
      .filter(slow)
      .map((x) => name + ': ' + x)
  })
  assert.deepEqual(found, [])
})

test('what changes on a narrow map is found by its class', () => {
  // A rule for each span would make the browser look at all of them again when the map gets narrow.
  const found = rules.flatMap(([name, css]) =>
    [...css.matchAll(/([^{};]+)\{/g)]
      .flatMap((m) => cut(m[1], ','))
      .flatMap((x) => (/\[data-narrow\]/.test(x) ? cut(x, ' >+~').slice(1) : []))
      .filter((x) => !/[.#[]/.test(without('not|has', x)))
      .map((x) => name + ': ' + x),
  )
  assert.deepEqual(found, [])
})

test('scrollbars look the same everywhere', () => {
  // Either of these turns off the ones of base.css, and Windows then draws its own with arrows.
  const others = rules.filter(
    ([name, css]) => name !== 'base.css' && /scrollbar-(color|width: thin)/.test(css),
  )
  assert.deepEqual(
    others.map(([name]) => name),
    [],
  )
})

test('a map keeps its lines when every node was put somewhere else', () => {
  // Nothing is left in the columns then, and a browser draws no lines in a picture without a height.
  const [, wires] = new Map(rules).get('canvas.css').match(/\n\.wires \{([^}]*)\}/)
  assert.match(wires, /min-height: [1-9]/)
})

test('every panel at the right stands in the same frame', () => {
  const beside = files.filter((name) => /className=\{?['"`]beside['"` ]/.test(read(name)))
  assert.deepEqual(beside, ['components/details/Beside.tsx'])
})

test('the group with the best hit comes first, and each shows only its first rows', async () => {
  const { rank, settle, shorten } = await load('features/search/rank')
  const { fromMark, within } = await load('lib/marks')
  const row = (group, score) => ({ group, score, text: 'shop' })
  const all = [row('files', 0.7), row('sessions', 0.9), row('go', 0.9), row('files', 1.2)]
  const ranked = shorten(rank(all, ['shop']), new Set())
  assert.deepEqual(
    ranked.flatMap((x) => x.rows),
    [all[3], all[0], all[1], all[2]],
  )

  // A guessed typo only counts as long as nothing fits as it is.
  const typo = { ...row('go', 0.9), loose: true }
  assert.deepEqual(settle([row('files', 1), typo]), [row('files', 1)])
  assert.deepEqual(settle([row('files', 0.7), typo]).length, 2)

  const files = Array.from({ length: 9 }, () => row('files', 1)),
    parts = (n, ...opened) => shorten([...files.slice(0, n), row('go', 1)], new Set(opened))
  assert.deepEqual(
    parts(9).map((x) => [x.group, x.rows.length, x.more]),
    [
      ['files', 7, true],
      ['go', 1, false],
    ],
  )
  assert.equal(parts(8)[0].rows.length, 8, 'a row that says so would take the place of the last one')
  assert.deepEqual([parts(9, 'files')[0].rows.length, parts(9, 'files')[0].more], [9, false])

  // The marks of a path are shown on its name and on its folder.
  assert.deepEqual(within([[2, 6]], 4), [[0, 2]])
  assert.deepEqual(within([[2, 6]], 0, 4), [[2, 4]])
  assert.deepEqual(within([[0, 3]], 3), [])

  // A narrow line begins a few words before the first word that was found.
  const long = 'Every change goes into a local list first, and then the release goes out',
    at = long.indexOf('release')
  const [line, [[from, to]]] = fromMark(long, [[at, at + 7]])
  assert.deepEqual([line, line.slice(from, to)], ['…and then the release goes out', 'release'])
  assert.deepEqual(fromMark(long, [[6, 12]]), [long, [[6, 12]]])
  assert.deepEqual(fromMark('', []), ['', []])
})

test('a direct match in any group beats scattered letters, regardless of the number of hits', async () => {
  const { rank, shorten } = await load('features/search/rank')
  const pictures = Array.from({ length: 12 }, (_, i) => ({
    group: 'files',
    text: `vox-bg_sling_a_up_x2-${i}.png`,
    score: 0.795,
  }))
  const line = { group: 'text', text: '# macOS and Linux', score: 0.7 }
  const file = { group: 'files', text: 'linux.ts', score: 1.1 }
  const first = (...rows) => shorten(rank(rows, ['linux']), new Set()).map((x) => x.rows[0])
  assert.deepEqual(first(...pictures, line), [line, pictures[0]])
  assert.deepEqual(first(line, ...pictures, file), [file, line])

  // These searches have no score of their own.
  const title = { group: 'earlier', text: 'Linux setup', score: 0 }
  const memory = { group: 'memory', text: 'Building on Linux', score: 0 }
  const chat = { group: 'said', text: 'Setup', part: 'Try Linux', score: 0 }
  assert.deepEqual(first(...pictures, chat, memory, title), [title, memory, chat, pictures[0]])
  assert.deepEqual(first(...pictures, chat), [chat, pictures[0]])
})

test('direct matches respect accents, aliases, and words split across a path', async () => {
  const { rank } = await load('features/search/rank')
  const file = { group: 'files', part: 'src/linux', text: 'setup.ts', score: 0.7 }
  const scattered = { group: 'sessions', text: 'List new user experiences', score: 0.9 }
  const page = { group: 'go', text: 'Sessions', also: 'terminal, trò chuyện', score: 0.8 }
  const chat = { group: 'text', text: 'Trò chuyện', score: 0.7 }
  for (const words of [['linux', 'setup'], ['linux\\setup']])
    assert.deepEqual(rank([scattered, file], words), [file, scattered])
  assert.deepEqual(rank([scattered, chat, page], ['tro', 'chuyen']), [page, chat, scattered])
})

test('without the program for it, names are still found', async () => {
  const { namesWith } = await load('lib/namesWith')
  const names = [
    { text: 'notes', note: 'C:/work/costs' },
    { text: 'Cost' },
    { text: 'Accost' },
    { text: 'Show the cost of a day' },
    { text: 'Bộ nhớ' },
    { text: 'Sessions', also: 'terminals, trò chuyện, sub-agents' },
  ]
  const find = (text) => namesWith(text, names, 9).map((x) => names[x.at].text)
  assert.deepEqual(find('cost'), ['Cost', 'Show the cost of a day', 'Accost', 'notes'])
  assert.deepEqual(find('cost day'), ['Show the cost of a day'])
  assert.deepEqual(find('bo'), ['Bộ nhớ'])
  assert.equal(namesWith('cost', names, 2).length, 2)
  // By another word for it, from the start of that word. Nothing of it is marked in the name.
  for (const word of ['terminal', 'tro chuyen', 'agent'])
    assert.deepEqual(find(word), ['Sessions'], word)
  assert.deepEqual(find('minal'), [])
  assert.deepEqual(namesWith('terminal', names, 9)[0].marks, [])
  // The first of these words counts the most.
  names.push({ text: 'New session', also: 'start, terminals' }, { text: 'Terms', also: 'agents' })
  assert.deepEqual(find('terminal'), ['Sessions', 'New session'])
  assert.deepEqual(find('agent'), ['Terms', 'Sessions'])
})

test('nobody is told about work on the page that shows it', async () => {
  const { showsItself } = await load('features/notices/model')
  assert.equal(showsItself('testDrafts', 'a', 'documents'), true)
  assert.equal(showsItself('testDrafts', 'a', 'home'), false)
  assert.equal(showsItself('drive', 'a', 'studio'), true)
  // The page of the costs only turns an icon.
  assert.equal(showsItself('costScan', undefined, 'machineCosts'), false)
})

test('a memory does not say its title twice', async () => {
  const { below, fits, everything, goesOn, isCut } = await load('features/memory/model')
  assert.equal(below('Use pnpm', '# Use pnpm\n\nNever npm.'), 'Never npm.')
  assert.equal(below('Use pnpm.', 'Use pnpm. Never npm.'), 'Never npm.')
  assert.equal(below('Use pnpm', 'Use pnpm for all scripts'), 'Use pnpm for all scripts')
  assert.equal(below('Prices', 'They are in cents.'), 'They are in cents.')
  assert.ok(isCut('Prices are in…', 'Prices are in cents, never in dollars.'))
  assert.equal(goesOn('Prices are in…', 'Prices are in cents.'), '… cents.')
  // The filter asks who has written it, and no longer who reads it.
  const m = { kind: 'project', place: 'shop', from: 'codex', at: Date.now(), reach: 'list' }
  assert.ok(fits(m, everything))
  assert.ok(fits(m, { ...everything, sort: 'new', client: 'codex' }))
  assert.ok(!fits(m, { ...everything, sort: 'check' }))
  assert.ok(!fits(m, { ...everything, client: 'claude' }))
  assert.ok(fits({ ...m, from: undefined }, { ...everything, client: 'you' }))
  // What no member has noted for itself is for the project. No choice is all of them.
  const mine = { ...m, member: 'm-lens' }
  assert.ok(fits(m, { ...everything, members: ['everyone'] }) && fits(mine, everything))
  assert.ok(fits(mine, { ...everything, members: ['m-lens'] }))
  assert.ok(
    !fits(mine, { ...everything, members: ['everyone'] }) &&
      !fits(m, { ...everything, members: ['m-lens'] }),
  )
  for (const one of [m, mine]) assert.ok(fits(one, { ...everything, members: ['everyone', 'm-lens'] }))
})

test('how complicated a session is, compared with the others of its project', async () => {
  const { effortOf, usualOf, enough } = await load('features/running/effort')
  const session = (n, more) => ({
    changed: 4 * n,
    work: {
      ...{ turns: 5 * n, thinking: 20 * n, thought: null, active: 60000 * n, read: 1e9 },
      ...{ fresh: 1000 * n, written: 1000 * n, out: 2000 * n, helped: 0, helpers: 0, failed: 2 * n },
      ...{ usd: null, ...more },
    },
  })
  const usual = usualOf(Array.from({ length: 11 }, (_, i) => session(i + 1)))
  assert.deepEqual([usual.turns, usual.tokens, usual.files], [30, 24000, 24])
  // Nobody has used a sub-agent, and that is no reason to call the first one endless.
  assert.ok(usual.helpers > 0)
  const middle = effortOf(session(6, { helpers: usual.helpers }), usual)
  // The one that is most like it had no sub-agent, so it was a little simpler.
  assert.deepEqual([middle.score, middle.level, middle.above, middle.most], [50, 'usual', 6, []])
  assert.equal(effortOf(session(60, { helpers: 99 }), usual).level, 'very')
  assert.equal(effortOf(session(1), usual).level, 'simple')
  // What a client does not record is left out, and is not counted as nothing.
  const some = effortOf(session(6, { thinking: null, helpers: usual.helpers }), usual)
  assert.equal(some.score, 50)
  assert.ok(!some.parts.some((x) => x.key === 'thinking'))
  // Too few sessions, or some that nobody has used, are not compared with.
  const nobody = session(1, { turns: 0 })
  const few = usualOf([...Array(enough - 1).fill(session(2)), nobody])
  assert.deepEqual([few.scores, few.turns > 0], [[], true])
})

test('session markers skip tool calls, results, compact summaries and progress reports', async () => {
  const { messagesOf, mergeMessages, markerAt } = await load('features/terminals/messages')
  const row = (place, kind, text) => ({ kind, place, text, id: String(place), at: place })
  const page = messagesOf([
    row(1, 'ask', 'Which **file**?'),
    { ...row(2, 'say', 'Checking'), complete: false },
    row(3, 'step', 'Read'),
    row(4, 'result', 'Tool output'),
    row(5, 'compact', 'A summary'),
    row(6, 'say', 'The updated file'),
  ])
  assert.deepEqual(
    page.map((h) => h.text),
    ['Which file?', 'The updated file'],
  )
  const history = messagesOf([row(6, 'say', 'The file'), row(7, 'ask', 'Next')])
  const all = mergeMessages(history, page)
  assert.deepEqual(
    all.map((h) => h.place),
    [1, 6, 7],
  )
  assert.equal(all[1].text, 'The updated file')
  const other = { ...page[1], id: 'second' }
  assert.equal(markerAt([...page, other], page[1]), 1)
  assert.equal(markerAt([...page, other], 6), 2)
  assert.equal(markerAt(all, 4), 0)
  assert.equal(markerAt(all), 2)
})

test('an ended session shows its conversation, and its terminal only after an error', async () => {
  const { leavesTalk } = await load('features/terminals/model')
  const session = { id: 'a', client: 'claude', since: 0, resume: 'key' }
  const ended = (more, rest) => ({ ...session, ended: { at: 1, code: 0, ...more }, ...rest })
  assert.equal(leavesTalk(session, false), false)
  assert.equal(leavesTalk(ended(), false), true)
  assert.equal(leavesTalk(ended({ code: 1, stopped: true }), false), true)
  // The reason of an error is in the terminal, unless nothing is in it.
  assert.equal(leavesTalk(ended({ code: 1 }), false), false)
  assert.equal(leavesTalk(ended({ code: 1 }), true), true)
  assert.equal(leavesTalk(ended({ code: 1, lost: true }), false), true)
  // Without its ID there is no conversation to read.
  assert.equal(leavesTalk(ended({}, { resume: undefined }), false), false)
})

test('a card says in which folder or worktree its session works', async () => {
  const { spotOf } = await load('features/running/model')
  const root = 'C:\\Work\\shop',
    trees = [{ id: 'fix1', path: 'C:/Work/trees/fix', branch: 'fix/cart' }]
  const at = (more) =>
    spotOf({ id: 'claude-7', terminal: null, tree: null, folder: null, ...more }, root, trees)
  assert.deepEqual(at(), { tree: false, name: 'shop', path: root })
  assert.deepEqual(at({ folder: 'apps/api' }), {
    ...{ tree: false, name: 'shop/apps/api', path: 'C:\\Work\\shop\\apps\\api' },
  })
  // By its folder, because Git can have given it another name.
  assert.deepEqual(at({ tree: 'fix1', folder: 'src' }), {
    ...{ tree: true, name: 'fix/src', path: 'C:/Work/trees/fix/src' },
  })
  // What Fledgent itself asks does not work in the project.
  assert.equal(at({ terminal: 'claude-7' }), null)
})

test('opening a live session selects it alone and leaves the client where it is', async () => {
  const { showLive } = await load('features/terminals/seen')
  const session = { client: 'codex', key: 'chat', terminal: null }
  const other = { client: session.client, key: session.key, agent: 'shop' }
  function open(s, list) {
    const calls = []
    showLive(
      {
        terminals: { setView: (view) => calls.push(view), look: (spot) => calls.push(spot) },
        outside: { list },
        lookAt: (x) => calls.push(x),
        openTerminal: (id) => calls.push(id),
        go: (page) => calls.push(page),
      },
      s,
    )
    return calls
  }
  assert.deepEqual(open(session, [{ ...other, client: 'claude' }, other]), ['one', other])
  // A newly started session may not be on the list of other windows yet.
  assert.deepEqual(open(session, []), ['one', { kind: 'outside', name: 'codex:chat' }, 'agentTerminals'])
  assert.deepEqual(open({ ...session, terminal: 'here' }, [other]), ['one', 'here'])
  assert.deepEqual(open({ ...session, terminal: 'run', key: null }, []), ['one', 'run'])
})

test('what Fledgent itself asks is shown like a session', async () => {
  const { sessionOf, lookOf } = await load('features/running/ownRuns')
  const { createTranslator } = await load('../../../packages/i18n/index')
  const now = 1e12,
    load1 = { cpu: 1, memory: 2, count: 1 }
  const question = (id, since, ended = null, more) => ({
    ...{ id, about: 'api', since: now - since, ended: ended && now - ended, failed: false },
    ...{ load: ended ? null : load1, ...more },
  })
  const run = {
    ...{ id: 'f1', op: 'testDrafts', agent: 'a', client: 'opencode', auto: true, of: 4 },
    ...{ since: now - 60000, ended: null, load: load1, asked: [] },
  }
  for (const locale of ['en', 'vi']) {
    const t = createTranslator(locale)
    const fresh = sessionOf(run, t, now)
    assert.equal(fresh.name, 'Fledgent')
    assert.deepEqual([fresh.client, fresh.state, fresh.terminal], ['opencode', 'working', 'f1'])
    assert.equal(fresh.doing.label, t('tidy.preparing'))
    // One question is what the run does. The answers before it are its last steps, the newest first.
    const failed = question('2', 45000, 30000, { failed: true })
    const second = { ...run, asked: [question('1', 50000, 45000), failed, question('3', 20000)] }
    const one = sessionOf(second, t, now)
    assert.equal(one.doing.label, t('tidy.step', { step: 3, steps: 4 }))
    assert.equal(one.doing.at, now - 20000)
    assert.deepEqual(one.tasks, [])
    assert.deepEqual(
      one.steps.map((s) => [s.label, s.took, s.failed]),
      [
        [t('running.question', { n: '2' }) + ' · api', 15000, true],
        [t('running.question', { n: '1' }) + ' · api', 5000, false],
      ],
    )
    // Its activity is counted like that of a session: the last column has the last 20 seconds.
    assert.equal(one.beat.length, 30)
    assert.deepEqual(one.beat.slice(-4), [0, 2, 1, 1])
    // Several of them hang beside it, on the map only.
    const three = { ...run, asked: [question('1', 9000), question('2', 8000), question('3', 7000)] }
    assert.deepEqual(
      sessionOf(three, t, now).tasks.map((x) => [x.id, x.kind, x.title]),
      ['1', '2', '3'].map((n) => [n, 'question', t('running.question', { n }) + ' · api']),
    )
    assert.deepEqual(lookOf(three, t).tasks, [])
    // More questions than expected do not make "5 of 4".
    const more = [1, 2, 3, 4].map((n) => question(String(n), 50000 - n, 40000 - n))
    const fifth = sessionOf({ ...run, asked: [...more, question('5', 100)] }, t, now)
    assert.equal(fifth.doing.label, t('tidy.step', { step: 5, steps: 5 }))
  }
})

test('a chart shows days, weeks or months without a gap, and ends at a clean number', async () => {
  const { dayOf, daysAgo, since } = await load('lib/dates'),
    { topOf } = await load('components/report/series')
  for (const [days, unit, most] of [
    [3, 'day', 14],
    [30, 'day', 31],
    [31, 'week', 5],
    [200, 'week', 31],
    [700, 'month', 25],
  ]) {
    const { unit: found, spans } = since(dayOf(daysAgo(days)))
    assert.equal(found, unit, days + ' days')
    assert.ok(spans.length <= most, `${days} days are ${spans.length} columns`)
    assert.ok(spans[0].from <= dayOf(daysAgo(days)), days + ' days')
    assert.ok(spans.at(-1).to >= dayOf(Date.now()), days + ' days')
    // The next one begins on the day after the last.
    for (let i = 1; i < spans.length; i++)
      assert.equal(Date.parse(spans[i].from) - Date.parse(spans[i - 1].to), 86400000, days + ' days')
  }
  for (const [max, whole, top] of [
    [7, true, 8],
    [1, true, 2],
    [96, false, 100],
    [0.031, false, 0.04],
    [1234, true, 1500],
  ])
    assert.ok(Math.abs(topOf(max, whole) - top) < 1e-9, `${max}: ${topOf(max, whole)}`)
})
