/*
 * What the skills web-tool and course-kit see on a page: texts, controls, contrast, and a board of
 * pictures. Both have the same copy, and a test compares them.
 */
import { text64 } from './browser.mjs'

export const desktop = { width: 1280, height: 800, mobile: false },
  phone = { width: 390, height: 844, mobile: true }

/** Runs in the page: what is on it, with its place, size, colour and name. */
export const survey = `() => {
  const seen = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const boxOf = (r) => [r.left, r.top + scrollY, r.right, r.bottom + scrollY]
  const texts = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement, text = n.textContent.replace(/\\s+/g, ' ').trim()
    if (!text || !seen(el) || el.closest('script,style,noscript,[aria-hidden=true]')) continue
    const range = document.createRange()
    range.selectNodeContents(n)
    const r = range.getBoundingClientRect(), style = getComputedStyle(el)
    if (r.width < 2 || r.height < 2) continue
    texts.push({ text, box: boxOf(r), size: parseFloat(style.fontSize), color: style.color, off: !!el.closest(':disabled') })
  }
  const nameOf = (el) => (el.getAttribute('aria-label') || [...(el.labels ?? [])].map((l) => l.innerText).join(' ') ||
    (el.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => document.getElementById(id)?.innerText ?? '').join(' ').trim() ||
    el.innerText || el.title || el.alt || '').trim()
  const controls = [...document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[tabindex="0"]')]
    .filter(seen).map((el) => {
      const own = el.getBoundingClientRect(), wrap = el.closest('label')?.getBoundingClientRect()
      const r = /checkbox|radio|file/.test(el.type) && wrap ? wrap : own
      return { tag: el.tagName.toLowerCase(), type: el.type ?? '', name: nameOf(el), hint: el.placeholder ?? '', box: boxOf(r),
        flow: el.tagName === 'A' && getComputedStyle(el).display === 'inline' }
    })
  return { texts, controls, wide: document.documentElement.scrollWidth, high: document.documentElement.scrollHeight,
    title: document.title, lang: document.documentElement.lang, viewport: !!document.querySelector('meta[name=viewport]'),
    dark: /dark/.test(getComputedStyle(document.documentElement).colorScheme) }
}`
/** Runs in the page: how well each text stands out in a picture, as in WCAG. */
export const measure = `async (data, texts) => {
  const picture = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
  const w = picture.width, h = picture.height, canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(picture, 0, 0)
  const all = ctx.getImageData(0, 0, w, h).data
  const light = (rgb) => {
    const [x, y, z] = rgb.map((c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * x + 0.7152 * y + 0.0722 * z
  }
  const one = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
  return texts.map(({ box: [l, t, r, b], color }) => {
    // Any way to write a colour becomes red, green and blue.
    one.clearRect(0, 0, 1, 1)
    one.fillStyle = color
    one.fillRect(0, 0, 1, 1)
    const own = [...one.getImageData(0, 0, 1, 1).data].slice(0, 3), mine = light(own), around = []
    const dx = Math.max(1, Math.floor((r - l) / 80)), dy = Math.max(1, Math.floor((b - t) / 24))
    for (let y = Math.max(0, t | 0); y < Math.min(h, b); y += dy)
      for (let x = Math.max(0, l | 0); x < Math.min(w, r); x += dx) {
        const i = (y * w + x) * 4
        if (Math.abs(all[i] - own[0]) + Math.abs(all[i + 1] - own[1]) + Math.abs(all[i + 2] - own[2]) > 60)
          around.push(light([all[i], all[i + 1], all[i + 2]]))
      }
    if (around.length < 12) return 99
    around.sort((a, b) => a - b)
    const back = around[Math.floor(around.length * (mine > 0.4 ? 0.75 : 0.25))]
    return (Math.max(mine, back) + 0.05) / (Math.min(mine, back) + 0.05)
  })
}`

/** Pictures of different sizes in rows. Runs in a page and gives a PNG. */
export const board = `async (list) => {
  const gap = 18, head = 30, high = 620, most = 2060
  const items = list.map((x) => ({ ...x, w: Math.round((high * x.width) / x.height) }))
  let x = gap, y = gap, wide = 0
  for (const i of items) {
    if (x > gap && x + i.w + gap > most) (x = gap), (y += high + head + gap)
    Object.assign(i, { x, y })
    x += i.w + gap
    wide = Math.max(wide, x)
  }
  const canvas = new OffscreenCanvas(wide, y + high + head + gap), ctx = canvas.getContext('2d')
  ctx.fillStyle = '#16191b'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.font = '600 17px system-ui, sans-serif'
  for (const i of items) {
    const blob = await (await fetch('data:image/jpeg;base64,' + i.data)).blob()
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(await createImageBitmap(blob), i.x, i.y + head, i.w, high)
    ctx.fillStyle = i.name.startsWith('Here it stopped') ? '#ff9d8a' : '#e8eeee'
    ctx.fillText(i.name, i.x + 2, i.y + 20, i.w - 4)
  }
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return (${text64})(new Uint8Array(await blob.arrayBuffer()))
}`
