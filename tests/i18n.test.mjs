import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { build } from 'esbuild'
import ts from 'typescript'
import { onlyWhere, partsOf, sources } from './code.mjs'
import { program, remove } from './program.mjs'

async function load(entry) {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
}
const i18n = await load('packages/i18n/index.ts')
const { catalogs, createFormat, createTranslator, locales, matchLocale } = i18n
const placeholders = (text) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort()
const variants = (entry) => Object.entries(typeof entry === 'string' ? { other: entry } : entry)
test('every language has the same keys and placeholders as English', () => {
  for (const locale of locales)
    for (const [group, entries] of Object.entries(catalogs.en.messages)) {
      const translated = catalogs[locale].messages[group]
      assert.deepEqual(Object.keys(translated).sort(), Object.keys(entries).sort(), `${locale}/${group}`)
      for (const [name, entry] of Object.entries(entries)) {
        const expected = placeholders(typeof entry === 'string' ? entry : entry.other)
        for (const [form, text] of variants(translated[name])) {
          assert.ok(text.trim(), `${locale}/${group}.${name} is empty`)
          // "the previous day" may leave out the number, but only outside the main form.
          const wanted =
            form === 'other' ? expected : expected.filter((p) => text.includes(p) || p !== '{count}')
          assert.deepEqual(placeholders(text), wanted, `${locale}/${group}.${name}`)
        }
      }
    }
})

test('plurals, numbers and dates follow the language', () => {
  const en = createTranslator('en'),
    vi = createTranslator('vi')
  assert.equal(en('common.sessions', { count: 1 }), '1 session')
  assert.equal(en('common.sessions', { count: 1200 }), '1,200 sessions')
  assert.equal(vi('common.sessions', { count: 1200 }), '1.200 phiên')
  assert.equal(createFormat('en', en).usd(1234.5), '$1,234.50')
  assert.equal(createFormat('vi', vi).usd(1234.5), '$1.234,50')
  assert.equal(createFormat('en', en).duration(300), '5 minutes')
  assert.equal(en.maybe('activity.event_unknown'), undefined)
  assert.equal(en.maybe('constructor.name'), undefined)
})

test('the system language is matched and English is the fallback', () => {
  assert.equal(matchLocale(['vi-VN', 'en-US']), 'vi')
  assert.equal(matchLocale(['fr-FR', 'en-GB']), 'en')
  assert.equal(matchLocale(['fr-FR']), 'en')
  assert.equal(matchLocale(['constructor']), 'en')
})

test('errors carry a code, and saved plain text still works', () => {
  const en = createTranslator('en')
  const error = new i18n.AppError('clientNotFound', { client: 'codex' })
  assert.match(error.message, /codex/)
  assert.deepEqual(i18n.toText(error), error.detail)
  assert.equal(i18n.translateText(error.detail, en), 'codex was not found in PATH outside the project.')
  assert.equal(i18n.translateText('ENOENT: old record', en), 'ENOENT: old record')
  assert.equal(i18n.translateText({ code: 'removedCode', text: 'kept' }, en), 'kept')
  assert.equal(i18n.fromCode('toString'), 'toString')
  // A reason that was saved without its code is recognized in every language.
  for (const locale of locales)
    assert.equal(i18n.codeOf(catalogs[locale].messages.errors.testClientMissing), 'testClientMissing')
  assert.equal(i18n.codeOf('something else'), undefined)
})

test('lists of names follow the language', () => {
  const list = (locale, ...rest) => createFormat(locale, createTranslator(locale)).list(...rest)
  const names = ['Claude Code', 'Codex', 'OpenCode']
  assert.equal(list('en', names), 'Claude Code, Codex and OpenCode')
  assert.equal(list('en', names, 'or'), 'Claude Code, Codex or OpenCode')
  assert.equal(list('vi', names), 'Claude Code, Codex và OpenCode')
  assert.equal(list('vi', names, 'or'), 'Claude Code, Codex hoặc OpenCode')
  assert.equal(list('en', names.slice(0, 1)), 'Claude Code')
})

/** Letters that only Vietnamese has, and a word with a capital letter in front of two small ones. */
const vietnamese = /[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ\u1EA0-\u1EF9]/i
const sentence = /(?:^|[.!?:]\s|\n)\P{L}*\p{Lu}\p{Ll}*(?:,? \p{Ll}+){2}/u
const names = /^(Fledgent|SkillLens|Freehand|SkillOpt-Sleep|BM25|HTTP|USD|MCP · stdio)$/
/** What is in quotes in the code and still no text for the user. */
const inCode = [
  ['apps/ui/src/features/files/Editor.tsx', /^Go to line$/, 'a CodeMirror translation key'],
  [
    'apps/ui/src/features/tasks/model.ts',
    /^\/\^(This session is being continued|Another language model started)/,
    'patterns matching client compact headers',
  ],
  ['packages/contracts/apps/*.ts', sentence, 'only agents read it'],
  ['engines/app/src/team/rounds.rs', sentence, 'instructions for Team chat clients'],
  ['engines/app/src/service/work.rs', sentence, 'where a message about a work says what is selected'],
  [
    'engines/app/src/team/setup.rs',
    /^(Wardrobe slots|Read the current draft|List project choices|Propose edits|No changes applied|Method not found)/,
    'MCP tool descriptions and protocol errors for the setup client',
  ],
  ['apps/ui/src/features/team/model.ts', sentence, 'initial procedures included in the member prompt'],
  ['engines/app/src/clients/profile.rs', sentence, 'only agents read it'],
  ['engines/app/src/clients/shared.rs', sentence, 'only agents read it'],
  ['engines/app/src/clients/codex/browser.rs', sentence, 'only agents read it'],
  ['engines/app/src/clients/opencode.rs', /^Answer the request\.$/, 'only agents read it'],
  [
    'engines/app/src/learning/optimize.rs',
    /^This is a text-only|^Verify changes/,
    'only agents read it',
  ],
  ['engines/app/src/learning/trial.rs', sentence, 'only agents read it'],
  ['engines/app/src/service/attachments.rs', /use freehand look FILE/, 'only agents read it'],
  ['engines/app/src/skills.rs', /^\\nInstalled skills\./, 'only agents read it'],
  ['engines/app/src/clients/start.rs', /^\[(See freehand profile|The rest is)/, 'only agents read it'],
  [
    'engines/app/src/clients/start.rs',
    /^(To find a task, search that folder|You can read and edit these files|Keep filenames and unrelated YAML)/,
    'task folder instructions for the agent starting a session',
  ],
  ['engines/app/src/clients/codex/asks.rs', /^None of the above$/, 'an option on the screen of Codex'],
  ['engines/app/src/clients/shelf.rs', /^Skills of this project$/, 'only a client reads it'],
  [
    'engines/app/src/team/pass.rs',
    /^(?:End your own group turn silently\b|No change\. This requires your current group turn\b|Method not found$)/,
    'the teammate receives these tool instructions and protocol replies',
  ],
  ['engines/app/src/messages/words.rs', sentence, 'only agents read it'],
  ['engines/app/src/service/sync/guides.rs', sentence, 'only agents read it'],
  ['engines/app/src/service/sync/skills.rs', sentence, 'only agents read it'],
  ['packages/contracts/builtins.ts', /^Xin chào Fledgent$/, 'an example for a tool that counts words'],
  ['packages/contracts/presets.ts', /^How does login work\?$/, 'an example for a tool that searches'],
  ['packages/contracts/words.ts', /\[đĐ\]/, 'a letter that is compared as another one'],
  ['apps/ui/src/features/activity/eventDetail.ts', /bật|^Gỡ gợi ý/, 'records of earlier versions'],
  ['engines/app/src/rules.rs', vietnamese, 'words that people use in their requests'],
  ['engines/app/src/history/mod.rs', /kiểm thử\|kiểm tra/, 'words that people use in their requests'],
  ['engines/app/src/service/learn.rs', /quy ước/, 'words that people use in their requests'],
  ['engines/app/src/learning/documents/text.rs', vietnamese, 'words that documents use'],
]
test('no text for the user stands outside the locale files', () => {
  const found = []
  for (const file of sources(['apps/ui/src', 'packages', 'engines/app/src'], /\.(tsx?|rs)$/)) {
    if (file.startsWith('packages/i18n/locales/')) continue
    for (const { node, quoted, before, ...part } of partsOf(file)) {
      if (!quoted) continue
      // Words between the tags of a page, except product names and code.
      const shown = node && ts.isJsxText(node)
      const code = shown && /^(code|pre)$/.test(node.parent.openingElement?.tagName.getText())
      const loose = shown && /\p{L}{2,}/u.test(part.text) && !names.test(part.text.trim()) && !code
      // A program that finds a mistake of ours says so in English, and nobody else sees it.
      const ours = /\b(expect|panic!|unreachable!)\($/.test(before)
      if (loose || vietnamese.test(part.text) || (sentence.test(part.text) && !ours))
        found.push({ file, ...part })
    }
  }
  onlyWhere(inCode, found, 'Texts belong into packages/i18n/locales, in both languages')
})

test('every message code used by the engine and the desktop shell exists', () => {
  const python = fs.readFileSync('engines/learning/__main__.py', 'utf8')
  const rust = fs.readFileSync('apps/desktop/src-tauri/src/main.rs', 'utf8')
  const codes = [
    ...[...python.matchAll(/["']error["']:\s*["'](\w+)["']/g)].map((m) => m[1]),
    ...[...rust.matchAll(/"(desktop\w+)"/g)].map((m) => m[1]),
  ]
  assert.equal(codes.length, 7)
  for (const code of codes) assert.ok(i18n.isMessageCode(code), code)
})

test('the app receives a code and the terminal receives text', (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'i18n tests ')))
  t.after(() => remove(home))
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    FLEDGENT_HOME: path.join(home, 'state'),
  }
  const request = (body) =>
    JSON.parse(
      spawnSync(program, ['_ask'], {
        env,
        encoding: 'utf8',
        input: JSON.stringify(body),
      }).stdout,
    )
  const relative = request({ op: 'create', name: 'demo', root: 'relative', client: 'claude' })
  assert.equal(relative.ok, false)
  assert.equal(relative.message.code, 'absolutePathRequired')
  assert.equal(relative.error, relative.message.text)
  assert.equal(request({ op: 'create', name: 'Not valid' }).message.code, 'invalidInput')

  // In a terminal everybody reads their own language, and an agent reads English.
  const status = (more) =>
    spawnSync(program, ['status', '--root', home], { env: { ...env, ...more }, encoding: 'utf8' })
  for (const [more, locale] of [
    [{ FLEDGENT_LOCALE: 'en' }, 'en'],
    [{ FLEDGENT_LOCALE: 'vi' }, 'vi'],
    [{ FLEDGENT_LOCALE: undefined, FLEDGENT_SESSION_AGENT: 'ra-1' }, 'en'],
  ]) {
    const cli = status(more)
    assert.notEqual(cli.status, 0)
    assert.equal(cli.stderr.trim(), catalogs[locale].messages.errors.initRequired)
  }
})

test('activity records from earlier versions are translated', async () => {
  const { eventDetail } = await load('apps/ui/src/features/activity/eventDetail.ts')
  const en = createTranslator('en')
  const fmt = createFormat('en', en)
  const read = (kind, detail) => eventDetail({ at: 0, rev: 0, kind, detail }, en, fmt)
  assert.equal(read('route', 'github · bật'), 'github · on')
  assert.equal(read('route', 'github · off'), 'github · off')
  assert.equal(read('learn', 'Gỡ gợi ý tự động'), 'Automatic suggestions removed')
  assert.equal(read('learn', 'pnpm test'), 'pnpm test')
  assert.equal(read('on', 'all'), 'All clients')
})

test('activity records are words and not the values they are stored as', async () => {
  const { eventDetail } = await load('apps/ui/src/features/activity/eventDetail.ts')
  const en = createTranslator('en')
  const fmt = createFormat('en', en)
  const read = (kind, detail) => eventDetail({ at: 0, rev: 0, kind, detail }, en, fmt)
  assert.equal(read('scan', '28'), '28 sessions')
  assert.equal(read('schedule', '86400'), 'Every day')
  assert.equal(read('schedule', '7200'), '2 hours')
  assert.equal(read('documents', '3 · +2'), '3 files · 2 published')
  assert.equal(read('resource', 'docs/API.md · 1'), 'docs/API.md · 1 line')
  assert.equal(read('growDocuments', '+2 ~0 -1'), '2 published · 1 deleted')
  assert.equal(read('trial', 'sleep · review · 0.2 → 0.8'), 'Ready to review · 20.0% → 80.0%')
  assert.equal(read('trial', 'SkillOpt-Sleep · waiting'), 'Waiting for confirmation')
  assert.equal(read('sleepAuto', 'on'), 'On')
  assert.equal(read('installSkill', 'pdf'), 'pdf')
})
