/*
 * One page as a visitor meets it: a phone, a computer, the keyboard, and letters twice as large.
 */
import fs from 'node:fs'
import path from 'node:path'
import { notes } from './browser.mjs'

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const phone = { width: 390, height: 844, mobile: true },
  computer = { width: 1440, height: 900, mobile: false }
/** No more than this many of one kind. The rest is counted. */
const most = 4

/** Runs in the page. */
const look = `() => {
  const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 0
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.x + scrollX, r.y + scrollY, r.width, r.height].map(Math.round) }
  const where = (e) => { const parts = []; for (let x = e; x && x !== document.body && parts.length < 4; x = x.parentElement) { if (x.id) { parts.unshift('#' + CSS.escape(x.id)); break } const same = [...(x.parentElement?.children ?? [])].filter((y) => y.tagName === x.tagName); parts.unshift(x.tagName.toLowerCase() + (same.length > 1 ? ':nth-of-type(' + (same.indexOf(x) + 1) + ')' : '')) } return parts.join(' > ') }
  const text = (e) => (e?.innerText ?? '').replace(/\\s+/g, ' ').trim()
  const name = (e) => e.getAttribute('aria-label') || text(e) || (e.getAttribute('aria-labelledby') ?? '').split(' ').map((i) => text(document.getElementById(i))).join(' ').trim() || e.title || e.querySelector('img')?.alt || e.querySelector('svg title')?.textContent || [...(e.labels ?? [])].map(text).join(' ') || (/^(submit|button)$/.test(e.type) && e.value) || ''
  const all = (q) => [...document.querySelectorAll(q)].filter(seen), one = (e, what) => ({ what, where: where(e), box: box(e) }), wrong = [], wide = document.documentElement.scrollWidth
  const add = (kind, list, what) => list.length && wrong.push({ kind, count: list.length, list: list.slice(0, ${most}).map((e) => one(e, what(e))) })
  const controls = all('a[href], button, input:not([type=hidden]), select, textarea, [role=button], [tabindex="0"]')
  add('name', controls.filter((e) => !name(e) && !e.placeholder), (e) => 'A ' + e.tagName.toLowerCase() + ' without a name. A screen reader says only what it is')
  add('label', all('input:not([type=hidden],[type=submit],[type=button]), select, textarea').filter((e) => !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && e.placeholder), (e) => 'The field "' + e.placeholder.slice(0, 40) + '" has a hint, but no label. The hint is gone as soon as somebody types')
  add('alt', all('img').filter((e) => !e.hasAttribute('alt')), (e) => 'A picture without a description: ' + (e.currentSrc || e.src).split('/').pop().slice(0, 60))
  add('broken', all('img').filter((e) => e.complete && !e.naturalWidth), (e) => 'A picture does not load: ' + (e.currentSrc || e.src).slice(0, 100))
  add('heavy', all('img').filter((e) => e.naturalWidth > e.clientWidth * devicePixelRatio * 2.2 && e.naturalWidth > 900), (e) => 'A picture has ' + e.naturalWidth + ' px and is shown with ' + e.clientWidth)
  const leaves = all('p, li, a, span, button, td, label, small, h1, h2, h3, h4, dd, dt').filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 2))
  add('small', leaves.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 12), (e) => 'Small text (' + parseFloat(getComputedStyle(e).fontSize) + ' px): ' + text(e).slice(0, 50))
  if (document.documentElement.clientWidth < 500) add('touch', controls.filter((e) => { const r = e.getBoundingClientRect(); return (r.width < 24 || r.height < 24) && getComputedStyle(e).display !== 'inline' && !/checkbox|radio/.test(e.type) }), (e) => { const r = e.getBoundingClientRect(); return 'Hard to hit with a thumb (' + Math.round(r.width) + ' x ' + Math.round(r.height) + ' px): ' + name(e).slice(0, 40) })
  const room = document.documentElement.clientWidth; if (wide > room + 2) add('wide', all('body *').filter((e) => e.getBoundingClientRect().right > room + 2 && ![...e.children].some((x) => x.getBoundingClientRect().right > room + 2)), (e) => 'The page is ' + wide + ' px wide on a screen of ' + room + '. This stands out')
  add('empty', all('a[href]').filter((e) => /^(click here|here|read more|more|learn more|hier|mehr|xem thêm|tại đây)$/i.test(text(e))), (e) => 'The link "' + text(e) + '" does not say where it leads')
  const headings = all('h1, h2, h3, h4, h5, h6').map((e) => ({ level: +e.tagName[1], text: text(e).slice(0, 80) }))
  const meta = (q) => document.querySelector(q)?.content?.trim() ?? ''
  return { wrong, wide, high: document.documentElement.scrollHeight, headings, title: document.title.trim(), lang: document.documentElement.lang,
    description: meta('meta[name=description]'), share: { title: meta('meta[property="og:title"]'), picture: meta('meta[property="og:image"]') }, robots: meta('meta[name=robots]'), viewport: meta('meta[name=viewport]'), main: !!document.querySelector('main, [role=main]') }
}`

export async function visit(browser, url, folder, name, after) {
  fs.mkdirSync(folder, { recursive: true })
  const tab = await browser.tab('about:blank', phone.width, phone.height),
    wrong = [],
    pictures = [],
    end = after ? '-after' : ''
  let page
  notes.length = 0
  for (const [kind, size] of [
    ['phone', phone],
    ['computer', computer],
  ]) {
    await tab.call('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1 })
    const { errorText } = await tab.call('Page.navigate', { url })
    if (errorText) throw Error(`${url} does not open: ${errorText}`)
    for (
      let i = 0;
      i < 100 && !(await tab.run(`() => document.readyState === 'complete'`).catch(() => false));
      i++
    )
      await wait(100)
    // Once to the end and back, so that pictures that wait for a visitor come in.
    await tab.run(`async () => { for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 14000); y += innerHeight * 0.8) { scrollTo(0, y); await new Promise((ok) => setTimeout(ok, 90)) } scrollTo(0, 0); await new Promise((ok) => setTimeout(ok, 500)) }`) // prettier-ignore
    const now = await tab.run(look),
      picture = `look/${name}-${kind}${end}.png`
    const high = Math.min(6000, Math.max(size.height, now.high))
    const { data } = await tab.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: size.width, height: high, scale: 1 } }) // prettier-ignore
    fs.writeFileSync(path.join(folder, `${name}-${kind}${end}.png`), Buffer.from(data, 'base64'))
    pictures.push(picture)
    for (const w of now.wrong) {
      // What is wrong on both screens is named once.
      if (kind === 'computer' && wrong.some((x) => x.kind === w.kind)) continue
      for (const x of w.list)
        wrong.push({ kind: w.kind, screen: kind, what: x.what, where: x.where, box: x.box, picture })
      if (w.count > w.list.length)
        wrong.push({
          kind: w.kind,
          screen: kind,
          what: `... and ${w.count - w.list.length} more of this kind`,
        })
    }
    page = now
  }
  const say = (what) => wrong.push({ kind: 'page', what })
  if (!page.title) say('The page has no title. It is what people see in a tab and in a search')
  else if (page.title.length > 65)
    say(`The title has ${page.title.length} letters. A search cuts it at about 60`)
  if (!page.description) say('There is no description for search and for shared links')
  if (!page.share.title || !page.share.picture)
    say('Shared in a chat, the page shows no picture or title (og:title, og:image)')
  if (!page.lang)
    say('The page does not say its language (html lang), so it is read aloud with the wrong voice')
  if (!page.viewport) say('There is no viewport line, so a phone shows a tiny computer page')
  else if (/user-scalable\s*=\s*no|maximum-scale\s*=\s*1\b/.test(page.viewport))
    say('Nobody can make the page larger with two fingers (viewport)')
  if (/noindex/.test(page.robots))
    say('Search engines are asked to leave this page out (noindex). Is that wanted?')
  const levels = page.headings.map((h) => h.level)
  if (levels.filter((n) => n === 1).length !== 1)
    say(`There are ${levels.filter((n) => n === 1).length} main headings (h1). One is right`)
  const jump = levels.findIndex((n, i) => i && n > levels[i - 1] + 1)
  if (jump > 0)
    say(
      `The headings jump from h${levels[jump - 1]} to h${levels[jump]} at "${page.headings[jump].text.slice(0, 40)}"`,
    )
  if (!page.main) say('There is no main part (main), so nobody can jump over the menu')
  // The keyboard
  const path2 = [],
    lost = []
  await tab.run('() => { document.activeElement?.blur?.(); scrollTo(0, 0) }')
  for (let i = 0; i < 40; i++) {
    const before = await tab.shoot()
    for (const type of ['rawKeyDown', 'keyUp']) await tab.call('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }) // prettier-ignore
    await wait(60)
    const now = await tab.run(`() => {
      const e = document.activeElement
      if (!e || e === document.body) return null
      const r = e.getBoundingClientRect(), s = getComputedStyle(e)
      return { tag: e.tagName.toLowerCase(), name: (e.getAttribute('aria-label') || e.innerText || e.placeholder || e.title || '').replace(/\\s+/g, ' ').trim().slice(0, 50), line: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0, shadow: s.boxShadow !== 'none', out: r.width < 2 || r.bottom < 0 || r.top > innerHeight, first: e.dataset.seenByCheck ? true : !(e.dataset.seenByCheck = '1') }
    }`)
    if (!now || now.first) break
    path2.push(now)
    // No line around it, and the picture is the same: nobody sees where they are.
    if (!now.line && !now.shadow && (now.out || (await tab.shoot()) === before)) lost.push(now)
  }
  if (!path2.length) say('The Tab key reaches nothing')
  if (lost.length)
    say(
      `With the keyboard nobody sees where they are at ${lost.length} of ${path2.length} places, first at "${lost[0].name || lost[0].tag}"`,
    )
  // Letters twice as large, as in the settings of a browser
  await tab.call('Emulation.setDeviceMetricsOverride', {
    width: 640,
    height: 512,
    deviceScaleFactor: 2,
    mobile: false,
  })
  await wait(300)
  const zoomed = await tab.run('() => document.documentElement.scrollWidth')
  if (zoomed > 660) say(`With letters of 200 % people have to scroll sideways (${zoomed} px on 640)`)
  for (const text of new Set(notes))
    wrong.push({ kind: 'console', what: 'The browser reports: ' + text })
  notes.length = 0
  await tab.close?.()
  const { headings, title, description, share, lang } = page
  return {
    url,
    at: new Date().toISOString(),
    title,
    description,
    share,
    lang,
    headings,
    keyboard: path2.map((x) => x.name || x.tag),
    pictures,
    wrong,
  }
}
