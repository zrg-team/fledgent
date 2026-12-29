#!/usr/bin/env node
/*
 * Looks at a website like a visitor, measures it and writes a report. Needs Node.js 22.19 or later and
 * Chrome or Edge. `measure` downloads Lighthouse once with npx, about 60 MB. It uses an empty browser
 * profile, sends no form and signs in nowhere.
 *
 *   site.mjs walk NAME URL [URL ...]      pictures on a phone and a computer, and what is wrong there
 *   site.mjs measure NAME URL [URL ...]   Lighthouse, three times for each page, the middle value counts
 *       --after       a second measurement after a repair, to compare
 *       --desktop     as on a computer. Without it: a phone with a slow network
 *       --runs 1      fewer runs, for a first look
 *   site.mjs links NAME URL               asks for every address on the page once
 *   site.mjs report NAME                  audit/NAME/findings.json and all results as one page
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { browserPath, fail, openBrowser } from './browser.mjs'
import { visit } from './visit.mjs'

const lighthouse = 'lighthouse@13.9.1'
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const args = process.argv.slice(2),
  flag = (name) => args.includes(name) && args.splice(args.indexOf(name), 1).length > 0
const after = flag('--after'),
  desktop = flag('--desktop')
let runs = 3
if (args.includes('--runs'))
  runs = Math.max(1, Math.min(5, Number(args.splice(args.indexOf('--runs'), 2)[1]) || 3))
const [command, name, ...rest] = args

const folder = () => {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name ?? ''))
    fail('Give the check a name such as bakery, then the addresses.')
  return path.resolve('audit', name)
}
function addresses() {
  const all = rest.map((x) => {
    const url = URL.parse(/^https?:/.test(x) ? x : 'https://' + x)
    return url && /^https?:$/.test(url.protocol) ? url.href : fail('This is not a web address: ' + x)
  })
  if (!all.length) fail('Which page? Give at least one address.')
  if (all.length > 20) fail('At most 20 pages at once.')
  return all
}
/** A short name for a page, for files: "home", "shop-bread". */
function short(url) {
  const { pathname, search } = new URL(url)
  const text = (pathname + search).toLowerCase().replace(/\.html?$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') // prettier-ignore
  return text.slice(0, 40) || 'home'
}
const keep = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(value, null, 1) + '\n')
}
const load = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : undefined)

async function walk() {
  const dir = folder(),
    browser = await openBrowser()
  for (const [i, url] of addresses().entries()) {
    if (i) await wait(2000)
    const page = await visit(browser, url, path.join(dir, 'look'), short(url), after)
    keep(path.join(dir, 'walk', short(url) + (after ? '-after' : '') + '.json'), page)
    console.log(`\n${page.title || '(no title)'}  ${url}`)
    for (const p of page.pictures) console.log('  picture  ' + path.relative('.', path.join(dir, p)))
    console.log(
      `  headings  ${
        page.headings
          .map((h) => `h${h.level} ${h.text}`)
          .join(' | ')
          .slice(0, 400) || 'none'
      }`,
    )
    for (const x of page.wrong)
      console.log(
        `CHECK: ${x.what}${x.where ? `  ${x.where}` : ''}${x.box ? `  box ${x.box.join(',')} in ${x.picture}` : ''}`,
      )
    if (!page.wrong.length) console.log('  Nothing was found by itself. Look at the pictures.')
  }
  await browser.close()
}

function program() {
  // Without a shell, so that a & in an address stays a part of it.
  const beside = path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npx-cli.js')
  if (fs.existsSync(beside)) return [process.execPath, [beside]]
  if (process.platform === 'win32') fail('npx was not found next to Node.js.')
  return ['npx', []]
}
function lighthouseRun(url, to) {
  const [file, first] = program()
  const set = desktop ? ['--preset=desktop'] : []
  fs.rmSync(to, { force: true })
  return new Promise((ok) => {
    const child = spawn(file, [...first, '--yes', lighthouse, url, '--output=json', '--output-path=' + to, '--quiet', '--chrome-flags=--headless=new', ...set], { env: { ...process.env, CHROME_PATH: browserPath() ?? '' } }) // prettier-ignore
    let said = ''
    child.stdout.on('data', (x) => (said += x))
    child.stderr.on('data', (x) => (said += x))
    const stop = setTimeout(() => child.kill(), 240000)
    child.on('exit', () => {
      clearTimeout(stop)
      // On Windows it can end with an error although the result is there.
      if (!fs.existsSync(to)) fail('Lighthouse gave no result:\n' + said.slice(-800))
      ok(JSON.parse(fs.readFileSync(to, 'utf8')))
    })
  })
}
const metrics = {
  'largest-contentful-paint': 'lcp',
  'cumulative-layout-shift': 'cls',
  'total-blocking-time': 'tbt',
  'first-contentful-paint': 'fcp',
  'speed-index': 'si',
}
async function measure() {
  const dir = folder()
  fs.mkdirSync(dir, { recursive: true })
  for (const url of addresses()) {
    const all = []
    for (let i = 0; i < runs; i++) {
      const to = path.join(dir, `run-${i}.json`)
      all.push(await lighthouseRun(url, to))
      fs.rmSync(to, { force: true })
    }
    const wrong = all.find((r) => r.runtimeError)
    if (wrong) fail(`${url}: ${wrong.runtimeError.message}`)
    // The run with the middle speed, because one run alone says little.
    all.sort((a, b) => (a.categories.performance?.score ?? 0) - (b.categories.performance?.score ?? 0))
    const mid = all[Math.floor(all.length / 2)],
      scores = Object.fromEntries(Object.entries(mid.categories).map(([id, c]) => [id, c.score === null ? null : Math.round(c.score * 100)])) // prettier-ignore
    const found = Object.values(mid.audits)
      .filter(
        (a) =>
          a.score !== null &&
          a.score < 0.9 &&
          !['manual', 'notApplicable', 'error'].includes(a.scoreDisplayMode),
      )
      .map((a) => ({
        id: a.id,
        title: a.title,
        value: a.displayValue,
        saves: a.metricSavings,
        where: (a.details?.items ?? []).slice(0, 6).map((x) => x.node?.selector ?? x.url ?? x.source?.url ?? x.label ?? x.description).filter(Boolean), // prettier-ignore
      }))
    const result = {
      ...{
        url: mid.finalDisplayedUrl,
        at: mid.fetchTime,
        version: mid.lighthouseVersion,
        screen: desktop ? 'desktop' : 'phone',
        runs: all.length,
      },
      ...{ scores, spread: all.map((r) => Math.round((r.categories.performance?.score ?? 0) * 100)) },
      metrics: Object.fromEntries(
        Object.entries(metrics).map(([id, key]) => [key, mid.audits[id]?.numericValue]),
      ),
      found,
    }
    keep(
      path.join(dir, 'measure', `${short(url)}-${result.screen}-${after ? 'after' : 'before'}.json`),
      result,
    )
    console.log(`\n${url}  (${result.screen}, ${all.length} runs, speed ${result.spread.join(' / ')})`)
    console.log('  ' + Object.entries(scores).map(([id, n]) => `${id} ${n ?? '-'}`).join('   ')) // prettier-ignore
    const m = result.metrics
    console.log(
      `  largest content after ${sec(m.lcp)}   blocked ${Math.round(m.tbt ?? 0)} ms   layout moves ${(m.cls ?? 0).toFixed(3)}`,
    )
    for (const f of found) console.log(`CHECK: ${f.id}: ${f.title}${f.value ? ' (' + f.value + ')' : ''}${f.where.length ? '\n         ' + f.where.slice(0, 3).map((w) => String(w).slice(0, 140)).join('\n         ') : ''}`) // prettier-ignore
  }
}
const sec = (ms) => (ms === undefined ? '-' : (ms / 1000).toFixed(1) + ' s')

async function links() {
  const dir = folder(),
    [url] = addresses(),
    browser = await openBrowser(),
    tab = await browser.tab(url, 1440, 900)
  await wait(800)
  const all = await tab.run(`() => [...new Map([...document.querySelectorAll('a[href]')].map((a) => [a.href.split('#')[0], a.textContent.trim().slice(0, 60)])).entries()]`) // prettier-ignore
  await browser.close()
  const list = all.filter(([href]) => /^https?:/.test(href)).slice(0, 60),
    dead = []
  for (const [href, text] of list) {
    const ask = (method) => fetch(href, { method, redirect: 'follow', signal: AbortSignal.timeout(12000) }).then((r) => (r.body?.cancel(), r.status), () => 0) // prettier-ignore
    let status = await ask('HEAD')
    if (status === 0 || status >= 400) status = await ask('GET')
    // Many websites refuse programs. That says nothing about visitors.
    if (status === 404 || status === 410 || status >= 500 || status === 0)
      dead.push({ href, text, status })
    await wait(250)
  }
  keep(path.join(dir, 'links.json'), { url, asked: list.length, of: all.length, dead })
  console.log(`${list.length} of ${all.length} addresses asked.`)
  for (const d of dead) console.log(`CHECK: ${d.status || 'no answer'}  "${d.text}"  ${d.href}`)
  if (!dead.length) console.log('All of them answer.')
}

function report() {
  const dir = folder(),
    file = path.join(dir, 'findings.json')
  if (!fs.existsSync(file))
    fail(`Write ${path.relative('.', file)} first. Its form is in references/report.md.`)
  let own
  try {
    own = load(file)
  } catch (e) {
    fail('findings.json can not be read: ' + e.message)
  }
  if (!own.verdict || !Array.isArray(own.findings))
    fail('findings.json needs "verdict" and a list "findings".')
  if (own.findings.length > 7)
    fail('More than seven findings help nobody. Put the smaller ones into "small".')
  const pictures = {}
  for (const [i, f] of own.findings.entries()) {
    for (const key of ['title', 'why', 'change', 'effort'])
      if (!f[key]) fail(`Finding ${i + 1} has no "${key}".`)
    for (const p of [f.picture, f.after].filter(Boolean)) {
      const from = path.join(dir, p)
      if (!path.resolve(from).startsWith(dir) || !fs.existsSync(from))
        fail(`Finding ${i + 1}: there is no picture ${p} in audit/${name}.`)
      pictures[p] ??=
        `data:image/${/\.jpe?g$/.test(p) ? 'jpeg' : 'png'};base64,` +
        fs.readFileSync(from).toString('base64')
    }
  }
  const results = fs.existsSync(path.join(dir, 'measure')) ? fs.readdirSync(path.join(dir, 'measure')).map((f) => ({ file: f, ...load(path.join(dir, 'measure', f)) })) : [] // prettier-ignore
  const data = JSON.stringify({ ...own, pictures, results, links: load(path.join(dir, 'links.json')) })
  const page = fs.readFileSync(path.join(import.meta.dirname, 'report.html'), 'utf8')
  const out = path.join(dir, 'report.html')
  fs.writeFileSync(
    out,
    page
      .replace('<html lang="en">', `<html lang="${String(own.lang ?? 'en').replace(/[^\w-]/g, '')}">`)
      .replace('/*DATA*/null', () => data.replaceAll('<', '\\u003c')),
  )
  console.log(path.relative('.', out) + `  ${(fs.statSync(out).size / 1024).toFixed(0)} KB`)
}

const commands = { walk, measure, links, report }
if (!commands[command]) {
  console.log(fs.readFileSync(import.meta.filename, 'utf8').match(/\/\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '')) // prettier-ignore
  process.exit(command ? 1 : 0)
}
try {
  await commands[command]()
} catch (e) {
  fail(e.message)
}
process.exit(0)
