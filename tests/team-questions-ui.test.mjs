import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

// Render the real Team surfaces without opening a browser, starting a terminal or contacting a client.
const { outputFiles } = await build({
  stdin: {
    resolveDir: 'apps/ui/src',
    loader: 'tsx',
    contents: `
      import { renderToStaticMarkup } from 'react-dom/server.edge'
      import { firstTexts, I18nProvider } from './i18n/I18nProvider'
      import { Composer, Questions } from './features/team/Questions'
      export { firstTexts }
      export const draw = (props) => renderToStaticMarkup(
        <I18nProvider><Questions {...props}/><Composer {...props}/></I18nProvider>
      )
    `,
  },
  define: { 'navigator.languages': '["en"]' },
  platform: 'browser',
  format: 'esm',
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  bundle: true,
  write: false,
  plugins: [
    {
      name: 'no-client',
      setup(build) {
        build.onResolve({ filter: /^\.\.\/\.\.\/services\/api$|^\.\/MemberIcon$/ }, ({ path }) => ({
          path,
          namespace: 'sample',
        }))
        build.onLoad({ filter: /.*/, namespace: 'sample' }, () => ({
          contents:
            'export const MemberIcon=()=>null, demo=false, finder={}, terminal={}, workFiles={}, teamRequest=()=>{throw Error("Unexpected request")}',
        }))
      },
    },
  ],
})
const { draw, firstTexts } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
)
await firstTexts()
const members = [
  { id: 'm-review', name: 'Lens', title: 'Reviewer', client: 'claude' },
  { id: 'm-build', name: 'Rivet', title: 'Builder' },
  { id: 'm-test', name: 'Fizz', title: 'Tester', client: 'opencode' },
]
const props = {
  ctx: {
    a: { id: 'shop', client: 'codex', available: { codex: true, claude: true, opencode: false } },
    terminals: { list: [{ id: 's-one' }, { id: 'live' }] },
  },
  tasks: { ready: true },
  book: { members, questions: [] },
}
const round = {
  id: 'q-one',
  mode: 'ask',
  at: 1,
  text: 'Should we ship?',
  answers: members.map((m, i) => ({
    member: m.id,
    name: m.name,
    client: m.client ?? 'codex',
    state: i === 2 ? 'skipped' : 'done',
    run: i === 2 ? undefined : 'session-' + i,
    text: ['YES\nTry it', 'NO\nFix loading'][i],
  })),
}

test('the composer counts only available members and names the excluded member and client', () => {
  const page = draw(props)
  assert.match(page, /2 recipients/)
  assert.match(page, /1 skipped/)
  assert.match(page, /Fizz \(OpenCode\)/)
  const nobody = draw({ ...props, who: ['m-test'] })
  assert.match(nobody, /0 recipients/)
  assert.match(nobody, /Choose an available member/)
  assert.match(nobody, /type="submit"[^>]*disabled/)
})

test('delivery, typing and overlapping turns show a single indicator per member', () => {
  const send = { ...round, answers: [{ ...round.answers[0], state: 'sending', run: undefined }] }
  const drawThread = (...questions) =>
    draw({ ...props, book: { members, questions }, question: round.id })
  assert.match(drawThread(send), /Sending to Lens/)
  const next = { ...send, id: 'q-update', parent: round.id, at: 5 }
  const first = { ...round, answers: [{ ...round.answers[0], state: 'working', session: 's-one' }] }
  const page = drawThread(next, first)
  assert.equal(page.match(/class="typingMember"/g)?.length, 1)
  assert.match(page, /Lens is typing/)
  assert.doesNotMatch(page, /Sending to Lens|No answer/)
  const continued = { ...round, answers: [{ ...round.answers[0], state: 'continued' }] }
  assert.doesNotMatch(drawThread(next, continued), /passed|No answer|Stopped|class="asked"/)
})
test('typing belongs only to active teammates and each reply is ordered by its own timestamp', () => {
  const render = (answers) =>
    draw({ ...props, book: { members, questions: [{ ...round, answers }] }, question: round.id })
  const active = render(
    round.answers.map((a, i) => ({ ...a, state: i === 2 ? 'queued' : 'working' })),
  )
  assert.equal(active.match(/class="typingMember"/g)?.length, 2)
  assert.equal(active.match(/class="typingBubble\b/g)?.length, 1)
  assert.equal(active.match(/class="typingDots"/g)?.length, 1)
  assert.match(active.replace(/<[^>]+>/g, ''), /Lens, Rivet are typing/)
  assert.doesNotMatch(active, /activePreview/)
  const background = draw({
    ...props,
    book: {
      members,
      questions: [
        { ...round, answers: round.answers.slice(0, 2).map((a) => ({ ...a, state: 'working' })) },
      ],
    },
  })
  assert.match(background, /activePreview">Lens, Rivet are typing…/)
  assert.match(active, /aria-label="Open Lens’s session"/)
  assert.match(active, /aria-label="Open Rivet’s session"/)
  assert.doesNotMatch(active, /Fizz is typing|class="asked"/)
  const mixed = render([
    { ...round.answers[0], state: 'working', waiting: true },
    { ...round.answers[1], state: 'working' },
    { ...round.answers[2], state: 'sending' },
  ])
  assert.equal(mixed.match(/class="typingBubble\b/g)?.length, 1)
  assert.equal(mixed.match(/class="typingDots"/g)?.length, 1)
  const status = mixed.slice(mixed.indexOf('class="typingBubble')).replace(/<[^>]+>/g, '')
  assert.match(status, /Lens needs your attention/)
  assert.match(status, /Sending to Fizz/)
  assert.match(status, /Rivet is typing/)
  const paused = render([
    { ...round.answers[0], run: undefined, session: 'live', state: 'working', waiting: true },
  ])
  assert.match(paused, /Lens needs your attention/)
  assert.match(paused, /class="typingBubble chatSession" aria-label="Open Lens’s session"/)
  assert.doesNotMatch(paused, /square-terminal|>Session<\/button>/)
  assert.doesNotMatch(paused, /Lens is typing/)
  const live = render([{ ...round.answers[0], run: undefined, session: 'live' }])
  assert.doesNotMatch(live, /class="oldVote"/)
  assert.match(live, /YES/)
  const history = render([{ ...round.answers[0], run: undefined, session: 'closed' }])
  assert.match(history, /Try it/)
  assert.doesNotMatch(history, /Open Lens’s session/)
  const delivered = render(round.answers.slice(0, 2).map((a, i) => ({ ...a, at: 12 - i })))
  const stream = delivered.slice(delivered.indexOf('role="log"'))
  assert.ok(
    stream.indexOf('Fix loading') >= 0 && stream.indexOf('Fix loading') < stream.indexOf('Try it'),
  )
  assert.equal(delivered.match(/class="asked"/g)?.length, 2)
  assert.doesNotMatch(delivered, /is typing/)
})

test('a live reply shows Markdown once and leaves completed actions until the end', () => {
  const partial = 'I checked **the plan**.'
  const answer = { ...round.answers[0], state: 'working', session: 'live', run: undefined, partial }
  const render = (reply) =>
    draw({
      ...props,
      book: { members, questions: [{ ...round, live: true, answers: [reply] }] },
      question: round.id,
    })
  const reading = render(answer)
  assert.match(reading, /<b>the plan<\/b>/)
  assert.match(reading, /aria-busy="true"/)
  assert.match(reading, /<b>the plan<\/b>\.<i class="typingDots"/)
  assert.equal(reading.match(/class="typingDots"/g)?.length, 1)
  const list = render({ ...answer, partial: 'Plan\n\n- First\n- Last\n\n' })
  assert.match(list, /Last<i class="typingDots"/)
  assert.equal(list.match(/class="typingDots"/g)?.length, 1)
  const quote = render({ ...answer, partial: '> A quote' })
  assert.match(quote, /A quote<i class="typingDots"/)
  const table = render({ ...answer, partial: 'A | B\n---|---\n1 | 2' })
  assert.match(table, /<\/table><\/div><i class="typingDots"/)
  assert.doesNotMatch(reading, /class="typingMember"|class="messageActions"|Try it/)
  const waiting = render({ ...answer, waiting: true })
  assert.match(waiting, /<b>the plan<\/b>/)
  assert.match(waiting, /Lens needs your attention/)
  assert.doesNotMatch(waiting, /class="typingDots"/)
  const done = render({ ...answer, state: 'done', text: partial + ' Done.' })
  assert.equal(done.match(/<b>the plan<\/b>/g)?.length, 1)
  assert.match(done, /class="messageActions"/)
  assert.doesNotMatch(done, /class="typingDots"/)
})

test('a late response shows the older question it is answering', () => {
  const earlier = { ...round, answers: [{ ...round.answers[0], at: 15 }] }
  const later = {
    ...round,
    id: 'q-two',
    parent: earlier.id,
    at: 10,
    text: 'Newer question',
    answers: [{ ...round.answers[1], at: 11 }],
  }
  const chat = draw({
    ...props,
    book: { members, questions: [later, earlier] },
    question: earlier.id,
  })
  const stream = chat.slice(chat.indexOf('role="log"'))
  assert.match(
    stream,
    /Newer question.*Fix loading.*class="replyContext" title="Should we ship\?".*Try it/s,
  )
  assert.equal(stream.match(/class="replyContext"/g)?.length, 1)
})
test('a completed round offers one session per real answer, shows costs and keeps skipped people visible', () => {
  const page = draw({ ...props, book: { members, questions: [round] }, question: round.id })
  assert.match(page, /2 of 2 answered/)
  assert.match(page, /Let them discuss/)
  assert.match(page, /Sum up/)
  assert.match(page, /Fizz/)
  assert.equal(page.match(/aria-label="Open (?:Lens|Rivet)’s session"/g)?.length, 2)
  assert.doesNotMatch(page, /square-terminal|>Session<\/button>/)
  assert.equal(page.match(/>Make a task<\/button>/g)?.length, 2)
  assert.match(page, /class="glance"/)
  assert.match(page, /data-vote="YES"/)
  assert.match(page, /data-vote="NO"/)
  assert.doesNotMatch(page, /data-vote="DEPENDS"/)
})

test('quiet participants are acknowledged without blank messages or a new round', () => {
  const silent = {
    ...round,
    answers: round.answers.slice(0, 2).map((a) => ({ ...a, state: 'quiet', text: undefined })),
  }
  const page = draw({ ...props, book: { members, questions: [silent] }, question: silent.id })
  assert.match(page, /2 passed/)
  assert.match(page, /Ask one member directly/)
  assert.doesNotMatch(page, /class="asked"|No answer|Let them discuss|Sum up/)
})

test('a single answer keeps complete Markdown and shows its vote only once', () => {
  const text = [
    'DEPENDS',
    '- **Read the settings** in `client.toml`.',
    '- Check the project.',
    '',
    'More context. '.repeat(80),
    '',
    'The final paragraph.',
  ].join('\n')
  const solo = { ...round, answers: [{ ...round.answers[0], text }] }
  const page = draw({ ...props, book: { members, questions: [solo] }, question: solo.id })
  assert.doesNotMatch(page, /class="glance"|\*\*Read the settings\*\*/)
  assert.equal(page.match(/data-vote="DEPENDS"/g)?.length, 1)
  assert.match(page, /<b>Read the settings<\/b>/)
  assert.match(page, /<code>client.toml<\/code>/)
  assert.match(page, /The final paragraph\./)
})

test('queued questions can be stopped, summaries present reviewable tasks and a decision', () => {
  const pending = { ...round, answers: [{ ...round.answers[0], state: 'queued', run: undefined }] }
  const active = draw({ ...props, book: { members, questions: [pending] }, question: round.id })
  assert.match(active, />Stop</)
  assert.doesNotMatch(active, /Sum up|Let them discuss/)
  const summary = {
    ...round,
    id: 'q-summary',
    parent: round.id,
    at: 2,
    mode: 'summary',
    answers: [
      {
        ...round.answers[0],
        text: 'Try a small release\n• Check loading\n• Test recovery\nReady to release?',
      },
    ],
  }
  const page = draw({
    ...props,
    book: { members, questions: [summary, round] },
    question: round.id,
  })
  assert.match(page, /Make 2 tasks/)
  assert.match(page, /For you to decide/)
  assert.match(page, /Ready to release\?/)
  assert.doesNotMatch(page, /Sum up/)
})

test('files of the project stay with their question, and a follow-up starts with them', () => {
  assert.match(draw(props), />Add files</)
  assert.doesNotMatch(draw(props), /askFiles/)
  const asked = { ...round, files: ['src/cart.ts', 'docs/prices.md'] }
  const summary = { ...round, id: 'q-sum', parent: round.id, at: 2, mode: 'summary', files: [] }
  const page = draw({
    ...props,
    book: { members, questions: [summary, asked] },
    question: round.id,
  })
  assert.match(page, /title="src\/cart.ts\ndocs\/prices.md"/)
  assert.match(page, /aria-label="Remove src\/cart.ts"/)
  assert.doesNotMatch(page, />Add files</)
  const direct = { ...asked, answers: [asked.answers[0]] }
  const followUp = { ...props, book: { members, questions: [direct] }, question: direct.id }
  assert.doesNotMatch(draw(followUp), /aria-label="Remove src\/cart.ts"/)
  assert.match(draw({ ...followUp, who: [members[0].id] }), /aria-label="Remove src\/cart.ts"/)
})
