/*
 * Gets three.js once, checks it, and turns a project with modules into ONE page that opens by
 * double click. Browsers refuse module files from file://, so every module travels inside the page.
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { fail } from './browser.mjs'

const version = '0.188.0'
const address = `https://registry.npmjs.org/three/-/three-${version}.tgz`
const sum = 'GaivmqgAanchd5Jcw3qV2BY6HwWjkJsYDIuG7MHFNAiVFqrJJjgUtZR+wfCNNIfoWb7pFGcI5nywzfeyvCamYg=='
const cache = path.join(homedir(), '.cache', 'scene-3d', 'three-' + version)
const addons = 'three/addons/'

/** Unpacks what a page can use: the library, its add-ons and the licence. */
function unpack(tar) {
  const wanted = /^package\/(build\/three\.(core|module)\.js|examples\/jsm\/.+\.js|LICENSE)$/
  const files = []
  for (let at = 0; at + 512 <= tar.length; ) {
    const text = (from, size) => tar.toString('utf8', at + from, at + from + size).replace(/\0.*$/s, '')
    const name = [text(345, 155), text(0, 100)].filter(Boolean).join('/')
    const size = parseInt(text(124, 12), 8) || 0
    if (wanted.test(name) && !name.includes('..'))
      files.push([name.slice(8), tar.subarray(at + 512, at + 512 + size)])
    at += 512 + Math.ceil(size / 512) * 512
  }
  return files
}
export async function getThree() {
  if (fs.existsSync(path.join(cache, 'done'))) return cache
  console.log(`Getting three.js ${version} from registry.npmjs.org (4.5 MB, only once).`)
  let bytes
  try {
    const answer = await fetch(address)
    if (!answer.ok) throw Error('the server answered ' + answer.status)
    bytes = Buffer.from(await answer.arrayBuffer())
  } catch (error) {
    fail(
      `three.js could not be downloaded: ${error.cause?.code ?? error.message}. The first run needs internet.`,
    )
  }
  if (createHash('sha512').update(bytes).digest('base64') !== sum)
    fail('The downloaded file is not the three.js that this skill was tested with. Nothing was saved.')
  for (const [name, data] of unpack(gunzipSync(bytes))) {
    const file = path.join(cache, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, name === 'LICENSE' ? data : slim(data.toString('utf8')))
  }
  fs.writeFileSync(path.join(cache, 'done'), '')
  return cache
}

/** Removes comments and the space at the start of lines. Text, templates and patterns stay. */
export function slim(code) {
  let out = '',
    i = 0
  const inside = []
  const value = () => {
    const before = out.trimEnd()
    if (!before) return false
    if (/[)\]}"'`]$/.test(before)) return true
    const word = before.match(/[\w$]+$/)?.[0]
    return !!word && !/^(return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await)$/.test(word)
  }
  const template = () => {
    // From a ` or the } of ${...} to the next ${ or the end of the template.
    const from = i++
    while (i < code.length) {
      if (code[i] === '\\') i += 2
      else if (code[i] === '`') return (i++, (out += code.slice(from, i)))
      else if (code[i] === '$' && code[i + 1] === '{')
        return ((i += 2), inside.push(0), (out += code.slice(from, i)))
      else i++
    }
  }
  while (i < code.length) {
    const c = code[i],
      two = code.slice(i, i + 2)
    if (two === '//') while (i < code.length && code[i] !== '\n') i++
    else if (two === '/*') i = code.indexOf('*/', i + 2) + 2
    else if (c === '"' || c === "'" || (c === '/' && !value())) {
      const from = i++
      for (let set = false; i < code.length; i++) {
        if (code[i] === '\\') i++
        else if (c === '/' && code[i] === '[') set = true
        else if (code[i] === ']') set = false
        else if (code[i] === c && !set) break
      }
      out += code.slice(from, ++i)
    } else if (c === '`') template()
    else if (c === '}' && inside.at(-1) === 0) (inside.pop(), template())
    else if (c === '\n' || c === '\r') {
      while (i < code.length && /\s/.test(code[i])) i++
      out = out.trimEnd() + '\n'
    } else {
      if (inside.length) inside[inside.length - 1] += c === '{' ? 1 : c === '}' ? -1 : 0
      out += c
      i++
    }
  }
  return out.trim() + '\n'
}

const kinds = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  glb: 'model/gltf-binary',
  hdr: 'application/octet-stream',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  woff2: 'font/woff2',
}
const specifier = /(\bfrom\s*|\bimport\s*\(?\s*)(['"])([^'"\n]+)\2(\s*with\s*\{[^}]*\})?/g

/** Follows the imports of `main.js` and gives every module with its name and its text. */
export async function collect(dir, more = []) {
  const three = await getThree(),
    found = new Map(),
    root = path.resolve(dir)
  const place = (name) =>
    name === 'three'
      ? path.join(three, 'build/three.module.js')
      : name === 'three/core'
        ? path.join(three, 'build/three.core.js')
        : name.startsWith(addons)
          ? path.join(three, 'examples/jsm', name.slice(addons.length))
          : path.join(root, name.slice(4))
  const full = (name, from) => {
    if (name === './three.core.js') return 'three/core'
    if (name === 'three' || name.startsWith(addons)) return name
    if (name.startsWith('./') || name.startsWith('../'))
      return path.posix.join(path.posix.dirname(from), name)
    fail(
      `${from} imports "${name}". Only three, three/addons/... and files of this folder can be imported.`,
    )
  }
  const add = (name, from) => {
    if (found.has(name)) return
    const file = place(name)
    if (name.startsWith('app/..') || !(name.startsWith('app/') || name.startsWith('three')))
      fail(`${from} imports a file outside of the folder.`)
    if (!fs.existsSync(file) || !fs.statSync(file).isFile())
      fail(`${from ?? 'The scene'} needs ${name.replace(/^app\//, '')}, but there is no such file.`)
    const end = path.extname(file).slice(1).toLowerCase()
    if (end === 'json') {
      const text = fs.readFileSync(file, 'utf8')
      try {
        JSON.parse(text)
      } catch (error) {
        fail(`${name.slice(4)} is not valid JSON: ${error.message}`)
      }
      return found.set(name, 'export default ' + text)
    }
    if (kinds[end]) {
      const data = fs.readFileSync(file).toString('base64')
      return found.set(name, `export default "data:${kinds[end]};base64,${data}"`)
    }
    if (!/^m?js$/.test(end))
      fail(`${from} imports ${name.slice(4)}. Use .js, .json, a picture, a sound or .glb.`)
    found.set(name, '')
    const code = fs.readFileSync(file, 'utf8')
    found.set(
      name,
      code.replace(specifier, (all, before, quote, to) => {
        if (!/^[./]|^three/.test(to) && !/^\s*import/.test(all) && !/\bfrom/.test(before)) return all
        const next = full(to, name)
        add(next, name.replace(/^app\//, ''))
        return before + quote + next + quote
      }) + (name.startsWith('app/') ? `\n//# sourceURL=${name.slice(4)}` : ''),
    )
  }
  for (const name of ['app/main.js', ...more]) add(name)
  return found
}

/** Writes `index.html` from `page.html` and all modules. `more` adds modules for a page of our own. */
export async function build(dir, out = path.join(dir, 'index.html'), more) {
  const page = path.join(dir, 'page.html')
  if (!fs.existsSync(page) || !fs.existsSync(path.join(dir, 'main.js')))
    fail(`There is no scene in ${dir}. Start one with: scene.mjs new NAME --kind scene`)
  const modules = await collect(dir, more)
  // Only the signs that an address can not hold are written in another way, which keeps it small.
  const signs = { '%': '%25', '#': '%23', '\n': '%0A', '\r': '', '\t': '%09', '<': '%3C' }
  const imports = {}
  for (const [name, code] of modules)
    imports[name] = 'data:text/javascript;charset=utf-8,' + code.replace(/[%#\n\r\t<]/g, (c) => signs[c])
  const html = fs.readFileSync(page, 'utf8')
  if (!html.includes('</body>')) fail('page.html has no </body>.')
  const licence = fs.readFileSync(path.join(cache, 'LICENSE'), 'utf8').trim()
  const head = `<!-- Made by scene.mjs from page.html and main.js. Change those and not this file. -->
<!-- three.js ${version}\n${licence.replaceAll('--', '- -')}\n-->\n`
  const scripts = `<script type="importmap">${JSON.stringify({ imports })}</script>
<script type="module">
import('app/main.js').catch((error) => { document.documentElement.dataset.stage = 'failed'; throw error })
</script>
`
  const all = html
    .replace(/<html/i, () => head + '<html')
    .replace(/<\/body>/i, () => scripts + '</body>')
  fs.writeFileSync(out, all)
  return Buffer.byteLength(all)
}
