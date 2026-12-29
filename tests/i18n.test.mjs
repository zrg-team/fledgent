import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { build } from 'esbuild'
import ts from 'typescript'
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
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const file = path.join(dir, e.name)
    return e.isDirectory() ? walk(file) : /\.tsx?$/.test(e.name) ? [file] : []
  })
}
function visit(file, look) {
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), 99, true, kind)
  const each = (node) => {
    look(node, source)
    ts.forEachChild(node, each)
  }
  each(source)
}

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

test('the interface has no text outside the locale files', () => {
  const found = []
  for (const file of walk('apps/ui/src'))
    visit(file, (node, source) => {
      const at = () =>
        `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.text.trim()}`
      // Words in JSX, except product names and code.
      if (ts.isJsxText(node) && /\p{L}{2,}/u.test(node.text)) {
        const allowed = /^(Fledgent|SkillLens|Freehand|SkillOpt-Sleep|BM25|HTTP|USD|MCP · stdio)$/
        if (
          !allowed.test(node.text.trim()) &&
          !/^(code|pre)$/.test(node.parent.openingElement?.tagName.getText())
        )
          found.push(at())
      }
      // Vietnamese letters in any string. Two files read older records or normalize search text.
      if (
        (ts.isStringLiteralLike(node) || ts.isTemplateHead(node)) &&
        /[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ\u1EA0-\u1EF9]/i.test(node.text) &&
        !/eventDetail\.ts$|mcp[\\/]catalog\.ts$/.test(file)
      )
        found.push(at())
    })
  assert.deepEqual(found, [])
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
  assert.equal(read('documents', '3 · +2'), '3 files · 2 added')
  assert.equal(read('resource', 'docs/API.md · 1'), 'docs/API.md · 1 line')
  assert.equal(read('growDocuments', '+2 ~0 -1'), '2 added · 1 deleted')
  assert.equal(read('trial', 'sleep · review · 0.2 → 0.8'), 'Ready to review · 20.0% → 80.0%')
  assert.equal(read('trial', 'SkillOpt-Sleep · waiting'), 'Waiting for confirmation')
  assert.equal(read('sleepAuto', 'on'), 'On')
  assert.equal(read('installSkill', 'pdf'), 'pdf')
})
