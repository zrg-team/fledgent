#!/usr/bin/env node
/*
 * A course as web pages: lessons, questions, and cards that come back. Needs Node.js 22 or later and
 * Chrome or Edge, nothing else.
 *
 *   course.mjs new NAME       a page to start from, in courses/NAME
 *   course.mjs check DIR      questions that give the answer away, weak cards, text and layout
 *   course.mjs look DIR       pictures of every lesson, a question, a card and the phone
 *   course.mjs build DIR      one HTML file to pass on, and the cards for Anki
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fail, note, notes, openBrowser, report } from './browser.mjs'
import { board, desktop, measure, phone, survey } from './survey.mjs'

const here = import.meta.dirname
const [command, target] = process.argv.slice(2)
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const short = (text) => '"' + (text.length > 46 ? text.slice(0, 44) + '…' : text) + '"'
/** These belong to the skill. A newer version replaces them in the folder of the course. */
const frame = ['course.js', 'course.css']

function create() {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(target ?? '')) fail('Give it a name such as how-tides-work.')
  const dir = path.resolve('courses', target)
  if (fs.existsSync(path.join(dir, 'index.html'))) fail(dir + ' has a course already.')
  fs.mkdirSync(dir, { recursive: true })
  const page = fs.readFileSync(path.join(here, 'template.html'), 'utf8')
  fs.writeFileSync(path.join(dir, 'index.html'), page.replaceAll('{name}', target))
  for (const name of frame) fs.copyFileSync(path.join(here, name), path.join(dir, name))
  console.log('Made ' + path.relative('.', path.join(dir, 'index.html')))
  console.log('Next: write the lessons, then run check and look.')
}
async function open() {
  if (!target) fail('Name the folder of the course, for example courses/how-tides-work.')
  const dir = path.resolve(target),
    file = path.join(dir, 'index.html')
  if (!fs.existsSync(file)) fail('There is no index.html in ' + dir)
  for (const name of frame) fs.copyFileSync(path.join(here, name), path.join(dir, name))
  // The questions as they were written, before the script of the page turns them into forms.
  const browser = await openBrowser()
  const tab = await browser.tab(pathToFileURL(file).href, desktop.width, desktop.height)
  const size = async (screen, height = screen.height) => {
    await tab.call('Emulation.setDeviceMetricsOverride', {
      ...{ width: screen.width, height, mobile: screen.mobile, deviceScaleFactor: 1 },
    })
    await wait(100)
  }
  const colors = async (scheme) => {
    await tab.call('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-color-scheme', value: scheme },
        { name: 'prefers-reduced-motion', value: 'reduce' },
      ],
    })
    await wait(60)
  }
  const info = await tab.run(`() => window.course && {
    title: document.title,
    lang: document.documentElement.lang,
    lessons: course.lessons.map((s) => {
      const copy = s.cloneNode(true)
      copy.querySelectorAll('.quiz,.steps,dl[data-cards],script,style').forEach((x) => x.remove())
      return {
        title: course.titleOf(s),
        words: copy.textContent.trim().split(/\\s+/).length,
        minutes: Number(s.dataset.minutes) || 0,
        sources: (s.dataset.source ?? '').split(/\\s+/).filter(Boolean),
        pictures: [...copy.querySelectorAll('svg,img,video,canvas,table,[data-picture]')].length,
        broken: [...s.querySelectorAll('img')].filter((x) => x.complete && !x.naturalWidth).map((x) => x.getAttribute('src')),
        nameless: [...copy.querySelectorAll('img:not([alt]),svg[role=img]:not([aria-label])')].length,
        quizzes: [...s.querySelectorAll('.quiz')].map((q) => ({
          question: q.querySelector('legend')?.textContent.trim() ?? '',
          choices: [...q.querySelectorAll('label')].map((l) => ({ text: l.innerText.trim() || l.textContent.trim(), right: 'right' in l.dataset, why: l.dataset.why })),
        })),
      }
    }),
    cards: course.cards.map((c) => {
      const flat = (x) => { const el = document.createElement('div'); el.innerHTML = x; return el.textContent.replace(/\\s+/g, ' ').trim() }
      return { ...c, frontText: flat(c.front), backText: flat(c.back) }
    }),
  }`)
  if (!info) fail('The page has no <main> with sections, or it does not load course.js at its end.')
  if (!info.lessons.length) fail('There are no lessons: every lesson is a <section> directly in <main>.')
  return { dir, browser, tab, info, size, colors }
}

function judge({ lessons, cards, lang }) {
  if (!lang) note('<html> has no lang. The buttons are then in English.')
  let longest = 0,
    all = 0
  const places = []
  for (const [i, s] of lessons.entries()) {
    const at = `lesson ${i + 1}`
    if (!s.title) note(`${at}: no heading.`)
    if (s.words > 700) note(`${at}: ${s.words} words. Split it, or put a question in the middle.`)
    if (s.words < 40) note(`${at}: only ${s.words} words. Is this a whole lesson?`)
    if (!s.pictures) note(`${at}: nothing to look at. Draw what the words say.`)
    if (!s.quizzes.length) note(`${at}: no question. People remember what they had to recall.`)
    if (!s.sources.length) note(`${at}: no data-source. Where can one check this?`)
    if (!s.minutes) note(`${at}: no data-minutes.`)
    for (const src of s.broken) note(`${at}: this picture does not load: ${src}`)
    if (s.nameless) note(`${at}: ${s.nameless} pictures without a description (alt or aria-label).`)
    for (const q of s.quizzes) {
      const right = q.choices.filter((c) => c.right)
      if (!q.question) note(`${at}: a question without words. It stands in the first <p>.`)
      if (right.length !== 1)
        note(`${at}: ${short(q.question)} has ${right.length} right answers. It needs exactly one.`)
      if (q.choices.length < 3) note(`${at}: ${short(q.question)} has fewer than three choices.`)
      for (const c of q.choices)
        if (!c.why) note(`${at}: the choice ${short(c.text)} does not say why (data-why).`)
      if (new Set(q.choices.map((c) => c.text.toLowerCase())).size < q.choices.length)
        note(`${at}: ${short(q.question)} has the same choice twice.`)
      if (right.length !== 1) continue
      all++
      const others = q.choices.filter((c) => !c.right).map((c) => c.text.length)
      if (right[0].text.length > Math.max(...others) * 1.25) longest++
      places.push(q.choices.indexOf(right[0]))
    }
  }
  if (all >= 3 && longest / all > 0.5)
    note(`In ${longest} of ${all} questions the right answer is clearly the longest. People see that.`)
  if (places.length >= 4 && new Set(places).size === 1)
    note(`The right answer is always number ${places[0] + 1}. Mix the places.`)
  const seen = new Map()
  for (const [i, c] of cards.entries()) {
    const at = `card ${i + 1} (lesson ${c.lesson + 1})`
    if (!c.backText) note(`${at}: no answer. Every <dt> needs a <dd> after it.`)
    if (c.frontText.length > 160) note(`${at}: the question is long: ${short(c.frontText)}`)
    if (c.backText.length > 170)
      note(`${at}: the answer is long (${c.backText.length} letters). One card, one fact.`)
    if ((c.backText.match(/[,;•]| and | und | và | et | y /g) ?? []).length > 3)
      note(
        `${at}: the answer looks like a list. Lists are hard to recall, so split it: ${short(c.backText)}`,
      )
    if (/^(yes|no|ja|nein|có|không|oui|non|sí)\b[.!]?$/i.test(c.backText))
      note(`${at}: a yes or no can be guessed: ${short(c.frontText)}`)
    const words = c.backText.toLowerCase()
    if (words.length > 3 && c.frontText.toLowerCase().includes(words))
      note(`${at}: the question gives the answer away: ${short(c.frontText)}`)
    const same = seen.get(c.frontText.toLowerCase())
    if (same) note(`${at}: the same question as card ${same}.`)
    seen.set(c.frontText.toLowerCase(), i + 1)
  }
  if (!cards.length) note('There are no cards. Without them most of it is forgotten in a week.')
}

async function check() {
  const { browser, tab, info, size, colors } = await open()
  judge(info)
  const told = new Set()
  const once = (key, text) => told.has(key) || (told.add(key), note(text))
  const rooms = [...info.lessons.keys(), ...(info.cards.length ? ['cards'] : [])]
  for (const [name, screen, scheme] of [
    ['', desktop, 'light'],
    [', dark', desktop, 'dark'],
    [', phone', phone, 'light'],
  ]) {
    // prettier-ignore
    await colors(scheme)
    for (const room of rooms) {
      const at = (room === 'cards' ? 'cards' : `lesson ${room + 1}`) + name
      await size(screen)
      await tab.run(
        `(room) => { course.go(room, true); if (room === 'cards') course.play([...course.cards], true) }`,
        room,
      )
      let page = await tab.run(survey)
      if (page.wide > screen.width + 2)
        once('wide' + room + name, `${at}: ${page.wide} px wide, so the page moves sideways.`)
      await size(screen, Math.min(7000, Math.max(screen.height, page.high)))
      page = await tab.run(survey)
      const contrast = await tab.run(measure, await tab.shoot(), page.texts)
      page.texts.forEach((x, i) => {
        const [l, , r] = x.box
        if (r > screen.width + 2 || l < -2)
          once('cut' + x.text, `${at}: text runs off: ${short(x.text)}`)
        if (x.size < 12) once('small' + x.text, `${at}: small text (${x.size} px): ${short(x.text)}`)
        if (!x.off && contrast[i] < (x.size >= 24 ? 3 : 4.5))
          once(scheme + x.text, `${at}: weak contrast (${contrast[i].toFixed(1)} : 1): ${short(x.text)}`)
      })
    }
  }
  await browser.close()
  const questions = info.lessons.reduce((n, s) => n + s.quizzes.length, 0),
    minutes = info.lessons.reduce((n, s) => n + s.minutes, 0)
  console.log(`${info.title}: ${info.lessons.length} lessons, ${minutes} minutes, ${questions} questions, ${info.cards.length} cards`) // prettier-ignore
  info.lessons.forEach((s, i) =>
    console.log(
      `  ${i + 1}. ${s.title || '(no heading)'}   ${s.words} words, ${s.sources.length} sources`,
    ),
  )
  report()
  if (!notes.length) console.log('No problems found. Now look at the pictures.')
}

async function look() {
  const { dir, browser, tab, info, size, colors } = await open()
  await colors('light')
  const out = path.join(dir, 'look')
  fs.rmSync(out, { recursive: true, force: true })
  fs.mkdirSync(out, { recursive: true })
  const pictures = []
  const take = async (name, screen, most = 1500) => {
    const { high } = await tab.run(survey),
      height = Math.min(most, Math.max(screen.height, high))
    await size(screen, height)
    pictures.push({ name, data: await tab.shoot(86), width: screen.width, height })
    await size(screen)
  }
  await size(desktop)
  for (const [i, s] of info.lessons.entries()) {
    await tab.run('(i) => course.go(i, true)', i)
    await take(`${i + 1}. ${s.title}`, desktop)
  }
  const asked = info.lessons.findIndex((s) => s.quizzes.length)
  if (asked >= 0) {
    await tab.run(
      `(i) => {
        course.go(i, true)
        const quiz = course.lessons[i].querySelector('.quiz')
        ;(quiz.querySelector('label:not([data-right]) input') ?? quiz.querySelector('input')).click()
        quiz.querySelector('button').click()
        quiz.scrollIntoView({ block: 'center' })
      }`,
      asked,
    )
    pictures.push({ name: 'A wrong answer', data: await tab.shoot(86), ...desktop })
  }
  if (info.cards.length) {
    await tab.run(
      `() => { course.go('cards', true); course.play([...course.cards], true); document.querySelector('.practice .go').click() }`,
    )
    pictures.push({ name: 'A card, turned over', data: await tab.shoot(86), ...desktop })
  }
  await tab.run('() => course.go(0, true)')
  await colors('dark')
  pictures.push({ name: 'Dark', data: await tab.shoot(86), ...desktop })
  await colors('light')
  await size(phone)
  await take('Phone', phone, 844)
  // A board with more pictures would be too small to judge.
  for (let from = 0; from < pictures.length; from += 9) {
    const file = path.join(out, `sheet${from ? '-' + (from / 9 + 1) : ''}.png`)
    fs.writeFileSync(file, Buffer.from(await tab.run(board, pictures.slice(from, from + 9)), 'base64'))
    console.log(path.relative('.', file))
  }
  await browser.close()
  report()
}

async function build() {
  const { dir, browser, info } = await open()
  await browser.close()
  const name = path.basename(dir)
  let page = fs.readFileSync(path.join(dir, 'index.html'), 'utf8')
  const read = (src) => {
    const file = path.resolve(dir, decodeURIComponent(src.split(/[?#]/)[0]))
    if (!file.startsWith(dir + path.sep) || !fs.existsSync(file))
      return void note('This file is not in the folder: ' + src)
    return fs.readFileSync(file)
  }
  const kinds = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', mp4: 'video/mp4', mp3: 'audio/mpeg', woff2: 'font/woff2' } // prettier-ignore
  const inside = (src) => {
    const data = /^(?:data|https?|#)/.test(src) ? undefined : read(src),
      kind = kinds[path.extname(src).slice(1).toLowerCase()]
    return data && kind ? `data:${kind};base64,${data.toString('base64')}` : src
  }
  page = page
    .replace(/<link[^>]*rel="stylesheet"[^>]*href="([^":]+)"[^>]*>/g, (all, src) => {
      const css = read(src)
      return css ? `<style>\n${css}</style>` : all
    })
    .replace(/<script src="([^":]+)"><\/script>/g, (all, src) => {
      const code = read(src)
      return code ? `<script>\n${code.toString().replaceAll('</script', '<\\/script')}</script>` : all
    })
    .replace(
      /(<(?:img|video|audio|source)[^>]*?\ssrc=")([^"]+)(")/g,
      (_, a, src, b) => a + inside(src) + b,
    )
    .replace(/url\(["']?([^"')]+)["']?\)/g, (_, src) => `url("${inside(src)}")`)
  const file = path.join(dir, name + '.html')
  fs.writeFileSync(file, page)
  console.log(`${path.relative('.', file)}  ${(page.length / 1024).toFixed(0)} KB, opens alone`)
  if (info.cards.length) {
    // Anki finds a card again by its guid, so a corrected text replaces the old one.
    const cell = (x) => x.replace(/\s+/g, ' ').replaceAll('\t', ' ')
    const rows = info.cards.map((c) => {
      const guid = createHash('sha1')
        .update(name + '\n' + c.frontText)
        .digest('hex')
        .slice(0, 12)
      const tag = `${name}::${String(c.lesson + 1).padStart(2, '0')}`
      return [guid, cell(c.front), cell(c.back), tag].join('\t')
    })
    const head = ['#separator:tab', '#html:true', '#guid column:1', '#deck:' + info.title, '#columns:Id\tFront\tBack\tTags', '#tags column:4'] // prettier-ignore
    const list = path.join(dir, name + '-anki.txt')
    fs.writeFileSync(list, [...head, ...rows].join('\n') + '\n')
    console.log(`${path.relative('.', list)}  ${rows.length} cards. In Anki: File, Import.`)
  }
  report()
}

const commands = { new: create, check, look, build }
if (!commands[command]) {
  console.log(
    fs
      .readFileSync(import.meta.filename, 'utf8')
      .match(/\/\*([\s\S]*?)\*\//)[1]
      .replace(/^ \* ?/gm, ''),
  )
  process.exit(command ? 1 : 0)
}
try {
  await commands[command]()
} catch (e) {
  fail(e.message)
}
process.exit(0)
