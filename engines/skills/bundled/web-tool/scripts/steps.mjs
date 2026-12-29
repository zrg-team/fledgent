/*
 * Does what a person does, step by step: real clicks and keys, and a look at the result. The skills
 * web-tool and extension-kit have the same copy of this file, and a test compares them.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fail, note } from './browser.mjs'
import { desktop, phone } from './survey.mjs'

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const keys = { Enter: 13, Tab: 9, Escape: 27, Backspace: 8, Delete: 46, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, ' ': 32 } // prettier-ignore
export async function key(tab, name) {
  const parts = name.split('+'),
    last = parts.pop(),
    code = keys[last] ?? last.toUpperCase().charCodeAt(0)
  const modifiers = parts.reduce((n, x) => n + ({ Alt: 1, Ctrl: 2, Meta: 4, Shift: 8 }[x] ?? 0), 0)
  const what = { key: last === 'Space' ? ' ' : last, windowsVirtualKeyCode: last === 'Space' ? 32 : code, modifiers } // prettier-ignore
  const text = last === 'Enter' ? '\r' : last.length === 1 && !modifiers ? last : undefined
  await tab.call('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...what })
  await tab.call('Input.dispatchKeyEvent', { type: 'keyUp', ...what })
}
/** For code in the page: reaches into parts that have an open shadow root, as many extensions add them. */
const deep = `const roots = (from = document) => [from, ...[...from.querySelectorAll('*')].filter((e) => e.shadowRoot).flatMap((e) => roots(e.shadowRoot))]
  const every = (query) => roots().flatMap((r) => [...r.querySelectorAll(query)])
  const active = (r = document) => r.activeElement?.shadowRoot?.activeElement ? active(r.activeElement.shadowRoot) : r.activeElement
  const at = (x, y, r = document) => { const e = r.elementFromPoint(x, y); return e?.shadowRoot && e.shadowRoot !== r ? (at(x, y, e.shadowRoot) ?? e) : e }`
/** Runs in the page: finds what a person would call by this name, and where to click it. */
const locate = `(name, fields) => {
  ${deep}
  const seen = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const flat = (x) => (x ?? '').replace(/\\s+/g, ' ').trim().toLowerCase(), wanted = flat(name)
  const words = (el) => [el.getAttribute('aria-label'), ...[...(el.labels ?? [])].map((l) => l.innerText),
    ...(el.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => document.getElementById(id)?.innerText),
    fields ? el.name : el.innerText, el.value && !fields ? el.value : '', el.placeholder, el.title, el.alt].map(flat).filter(Boolean)
  const list = (query) => every(query).filter(seen)
  const open = document.querySelector('dialog[open]'), inside = (el) => !open || open.contains(el)
  const kinds = fields ? ['input,select,textarea,[contenteditable]'] : ['button,a,summary,label,input,select,textarea,[role],[tabindex],[draggable=true]', '*']
  let el
  for (const query of kinds) {
    const all = list(query).filter(inside)
    el = all.find((x) => words(x).includes(wanted)) ?? all.filter((x) => words(x).some((w) => w.includes(wanted))).at(query === '*' ? -1 : 0)
    if (el) break
  }
  if (!el) return
  el.scrollIntoView({ block: 'center', behavior: 'instant' })
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 200)
  const top = at(x, y)
  const free = !top || el.contains(top) || top.contains(el) || [...(el.labels ?? [])].some((l) => l.contains(top))
  if (fields) el.focus()
  return { x, y, free, type: el.type ?? '', tag: el.tagName.toLowerCase(), off: !!el.disabled, by: top?.tagName.toLowerCase() }
}`

/** Reads one step, such as: type "Name" = "Milk" */
function parse(line, number) {
  const m = line.match(/^(\w+)\s*(?:"((?:[^"\\]|\\.)*)"|(\S+))?\s*(?:=\s*"((?:[^"\\]|\\.)*)")?\s*$/)
  if (!m) fail(`steps.txt line ${number} can not be read: ${line}`)
  const plain = (x) => x?.replace(/\\(.)/g, '$1')
  return { number, line, op: m[1].toLowerCase(), what: plain(m[2]) ?? m[3], value: plain(m[4]) }
}

/** Does all steps, and takes the pictures that they ask for. */
export async function walk(opened, more = {}) {
  const { dir, url } = opened
  // Which page is in front can change between two steps.
  const tab = Object.fromEntries(
    ['run', 'shoot', 'call'].map((name) => [name, (...x) => opened.tab[name](...x)]),
  )
  const size = (...x) => opened.size(...x),
    colors = (...x) => opened.colors(...x)
  const file = path.join(dir, 'steps.txt')
  if (!fs.existsSync(file)) fail('There is no steps.txt in ' + dir)
  const steps = fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((x, i) => [x.trim(), i + 1])
    .filter(([x]) => x && !x.startsWith('#'))
    .map(([x, i]) => parse(x, i))
  if (!steps.some((s) => ['see', 'value', 'not'].includes(s.op)))
    note('steps.txt never looks at a result. Add lines with see or value.')
  const saved = path.join(dir, 'look', 'saved')
  fs.rmSync(saved, { recursive: true, force: true })
  fs.mkdirSync(saved, { recursive: true })
  await tab.call('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: saved })
  const pictures = []
  const text = () =>
    tab.run(
      `() => {
        ${deep}
        const added = roots().slice(1).flatMap((r) => [...r.children]).map((e) => e.innerText ?? '').join('\\n')
        return (document.querySelector('dialog[open]')?.innerText ?? '') + '\\n' + document.body.innerText + '\\n' + added + '\\n' + every('input,textarea,select,output').map((e) => e.selectedOptions?.[0]?.text ?? e.value).join('\\n')
      }`,
    )
  const flat = (x) => x.replace(/\s+/g, ' ').toLowerCase()
  const has = async (what) => flat(await text()).includes(flat(what))
  async function until(test, ms = 3000) {
    for (let t = 0; t < ms; t += 60) {
      if (await test()) return true
      await wait(60)
    }
    return test()
  }
  async function spot(what, fields) {
    let at
    if (!(await until(async () => (at = await tab.run(locate, what, fields)))))
      throw Error(`nothing here is called "${what}"`)
    if (at.off) throw Error(`"${what}" is turned off`)
    if (!at.free) throw Error(`"${what}" is covered by a ${at.by}`)
    return at
  }
  async function press({ x, y }) {
    await tab.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    for (const type of ['mousePressed', 'mouseReleased'])
      await tab.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
  }
  async function load() {
    await tab.call('Page.navigate', { url })
    await wait(80)
    await until(() => tab.run(`() => document.readyState === 'complete'`))
    await wait(120)
  }
  const files = () => fs.readdirSync(saved).filter((f) => !f.endsWith('.crdownload'))
  const ops = {
    async click({ what }) {
      await press(await spot(what))
    },
    async type({ what, value = '' }) {
      const { tag, type } = await spot(what, true)
      if (/^(date|time|month|week|datetime-local|color|range)$/.test(type) || tag === 'select')
        return ops.choose({ what, value })
      await key(tab, process.platform === 'darwin' ? 'Meta+a' : 'Ctrl+a')
      if (value) await tab.call('Input.insertText', { text: value })
      else await key(tab, 'Backspace')
    },
    async choose({ what, value }) {
      await spot(what, true)
      const ok = await tab.run(
        `(value) => {
          ${deep}
          const el = active()
          if (el.tagName === 'SELECT') {
            const one = [...el.options].find((o) => o.text.trim().toLowerCase() === value.toLowerCase() || o.value === value)
            if (!one) return false
            el.value = one.value
          } else Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
          for (const kind of ['input', 'change']) el.dispatchEvent(new Event(kind, { bubbles: true }))
          return el.tagName === 'SELECT' || el.value === value
        }`,
        value,
      )
      if (!ok) throw Error(`"${what}" can not be "${value}"`)
    },
    press: ({ what }) => key(tab, what),
    async see({ what }) {
      if (!(await until(() => has(what)))) throw Error(`"${what}" is not on the page`)
    },
    async not({ what }) {
      await wait(120)
      if (await has(what)) throw Error(`"${what}" is on the page`)
    },
    async value({ what, value }) {
      let is
      const read = `(name) => { ${deep}; const el = (${locate})(name, true) && active(); return el ? el.value : undefined }`
      if (!(await until(async () => (is = await tab.run(read, what)) === value)))
        throw Error(`"${what}" is ${is === undefined ? 'not there' : '"' + is + '"'}, not "${value}"`)
    },
    reload: load,
    async clear() {
      await tab.run('() => { localStorage.clear(); sessionStorage.clear() }')
      await load()
    },
    async saved({ what }) {
      if (!(await until(() => files().length > 0))) throw Error('no file was saved')
      const all = files().map((f) => fs.readFileSync(path.join(saved, f), 'utf8'))
      if (what && !all.some((x) => x.includes(what))) throw Error(`the saved file has no "${what}"`)
    },
    /** Gives the saved file back, as if the user had chosen it. */
    async open() {
      const [name] = files()
      if (!name) throw Error('no file was saved before')
      const { root } = await tab.call('DOM.getDocument', { depth: 1 })
      const { nodeId } = await tab.call('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' }) // prettier-ignore
      if (!nodeId) throw Error('the page has no field for a file')
      await tab.call('DOM.setFileInputFiles', { nodeId, files: [path.join(saved, name)] })
    },
    phone: () => size((opened.screen = phone)),
    desktop: () => size((opened.screen = desktop)),
    dark: () => colors('dark'),
    light: () => colors('light'),
    wait: ({ what }) => wait(Math.min(10000, Number(what) || 300)),
    async picture({ what }) {
      await wait(250)
      pictures.push({ name: what ?? 'Step', data: await tab.shoot(88), ...(opened.screen ?? desktop) })
    },
  }
  Object.assign(ops, more)
  let bad
  for (const step of steps) {
    const act = ops[step.op]
    if (!act)
      fail(`steps.txt line ${step.number}: "${step.op}" is not a step. There are: ${Object.keys(ops).join(', ')}`) // prettier-ignore
    try {
      await act(step)
      console.log('  ok      ' + step.line)
    } catch (e) {
      bad = step
      console.log('  FAILED  ' + step.line + '\n          ' + e.message)
      pictures.push({
        name: 'Here it stopped: ' + step.line,
        data: await tab.shoot(88),
        ...(opened.screen ?? desktop),
      })
      break
    }
  }
  return { bad, pictures, count: steps.length }
}
