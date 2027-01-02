// What is new in a version. One part of CHANGELOG.md becomes the page on GitHub and the few lines in
// the app. How to write it is in "Release notes" in CONTRIBUTING.md.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { cover } from './cover.mjs'

export const home = 'https://github.com/zrg-team/fledgent'
export const book = 'CHANGELOG.md'
/** The pictures of a version. Its page shows them from here, so they are never changed later. */
export const folder = (version) => `docs/assets/releases/${version}`
const coverOf = (version) => `${folder(version)}/cover.svg`

const agreed = new URL('../engines/app/contracts.json', import.meta.url)
const clients = Object.values(JSON.parse(readFileSync(agreed, 'utf8')).clients).map((x) => x.name)

/**
 * What a change is about: the words for it, its icon, and the Bit on the banner. The first one that
 * fits counts, so a special word is above a general one.
 */
export const areas = [
  [/\bmemor(y|ies)\b|\bremember/i, '🧠', 'memory'],
  [/\b(team|members?)\b/i, '🤖', 'team'],
  [/\b(running|maps?|containers?|docker|CI)\b/i, '📡', 'running'],
  [/\b(tasks?|boards?|checklists?)\b/i, '✅', 'rules'],
  [/\b(terminals?|shells?)\b/i, '⌨️', 'terminal'],
  [/\b(sessions?|conversations?|messages?)\b/i, '💬', 'asking'],
  [/\b(results?|images?|pictures?|gallery)\b/i, '🖼️', 'results'],
  [/\b(costs?|prices?|limits?|tokens?)\b/i, '💰', 'costs'],
  [/\b(skills?|grown|learn(s|ed|ing)?|tests?|tested)\b/i, '🌱', 'learning'],
  [/\b(rules?|instructions?)\b/i, '📜', 'rules'],
  [/\b(mcp|servers?|tools?)\b/i, '🔌', 'plug'],
  [RegExp(`\\b(clients?|${clients.join('|')})\\b`, 'i'), '🤝', 'multitasking'],
  [/\b(search|find|filters?)\b/i, '🔎', 'searching'],
  [/\b(storage|disk|clean(s|ed)?)\b/i, '📦', 'storage'],
  [/\b(files?|folders?)\b/i, '📁', 'storage'],
  [/\b(keys?|permissions?|private|sign(s|ed)? in)\b/i, '🔑', 'key'],
  [/\b(languages?|vietnamese|english)\b/i, '🌐', 'language'],
  [/\b(themes?|colors?|window)\b/i, '🎨', 'home'],
  [/\b(fast(er)?|quick(er|ly)?|speed|smooth(er|ly)?)\b/i, '⚡', 'launch'],
  [/\b(updates?|install(s|ed)?|starts?|startup)\b/i, '🚀', 'launch'],
  [/\b(apps?)\b/i, '🧩', 'apps'],
  [/./, '✨', 'done'],
]
/** The title says it best. The rest only counts when nothing in the title is known. */
export const areaOf = (title, text = '') => {
  const general = areas.at(-1)
  const find = (words) => areas.find(([about]) => about.test(words)) ?? general
  const own = find(title)
  return own === general ? find(text) : own
}

const icon = /^\p{Extended_Pictographic}[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{FE0F}\u{200D}]*/u
const plain = (text) => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '')
/** Parts of a version that are lists. Every other heading is a highlight. */
const lists = { 'also new': 'more', fixed: 'fixed' }
const listOf = (heading) => lists[heading.replace(icon, '').trim().toLowerCase()]

/** The text about a version in CHANGELOG.md. */
export function notesOf(version, text = readFileSync(book, 'utf8')) {
  const parts = text.replaceAll('\r', '').split(/^## /m)
  return parts
    .find((part) => part.split('\n')[0].trim() === version)
    ?.split('\n')
    .slice(1)
    .join('\n')
    .trim()
}
/** All versions that have notes, the newest first. */
export const versionsIn = (text) =>
  [...text.matchAll(/^## (\d+\.\d+\.\d+)\s*$/gm)].map(([, version]) => version)

const entry = (raw) => {
  const text = raw.replace(/\s*\n\s*/g, ' ').trim()
  const said = text.replace(icon, '').trim()
  const title = said.match(/^\*\*(.+?)\*\*/)?.[1] ?? said.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? said
  return {
    icon: text.match(icon)?.[0],
    title: plain(title).replace(/\.$/, ''),
    text: said,
  }
}
/** The parts of the notes: one sentence, the highlights, and what else is new or repaired. */
export function read(notes) {
  const [start, ...blocks] = notes.split(/^### /m)
  const entries = (text) => text.split(/^- /m).slice(1).map(entry)
  // People also write an entry right below the version. It belongs to what else is new.
  const found = {
    opening: start.split(/^- /m)[0].trim(),
    highlights: [],
    more: entries(start),
    fixed: [],
  }
  for (const block of blocks) {
    const [heading, ...rest] = block.split('\n')
    const text = rest.join('\n').trim(),
      list = listOf(heading)
    if (list) found[list].push(...entries(text))
    else {
      const pictures = [...text.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)]
      found.highlights.push({
        icon: heading.match(icon)?.[0],
        title: heading.replace(icon, '').trim(),
        text,
        pictures: pictures.map(([, alt, file]) => ({ alt, file })),
      })
    }
  }
  return found
}

/**
 * CHANGELOG.md with an icon for everything in this version that has none. The general one counts as
 * none, because the words can have changed since. Any other icon stays as somebody has chosen it.
 */
export function withIcons(version, text) {
  const general = areas.at(-1)[1]
  const add = (start, line) => {
    const words = line.startsWith(general) ? line.replace(icon, '').trim() : line
    if (icon.test(words) || (start !== '- ' && listOf(words))) return start + words
    const { title, text } = entry(words)
    return `${start}${areaOf(title, text)[1]} ${words}`
  }
  return text
    .split(/^(?=## )/m)
    .map((part) =>
      part.split('\n')[0].slice(3).trim() === version
        ? part.replace(/^(### |- )(?=\S)(.+)$/gm, (_, start, line) => add(start, line))
        : part,
    )
    .join('')
}
/** The files that the notes still need, with their text. Nobody has to write these. */
export function notesChanges(version, draft) {
  const changes = new Map(),
    now = (file) => existsSync(file) && readFileSync(file, 'utf8')
  const text = now(book),
    next = withIcons(version, draft ?? text),
    { highlights, more, fixed } = read(notesOf(version, next))
  const bits = [...highlights, ...more, ...fixed].map(({ title, text }) => areaOf(title, text)[2])
  const banner = cover(version, [...new Set([...bits, 'done', 'launch', 'working'])])
  if (next !== text) changes.set(book, next)
  if (now(coverOf(version)) !== banner) changes.set(coverOf(version), banner)
  return changes
}
export function saveNotes(changes) {
  for (const [file, text] of changes) {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  return changes
}

const most = {
  opening: 140,
  highlights: 3,
  text: 320,
  entry: 180,
  picture: 5e6,
}
/** Validate the proposed text and images before changing anything. */
export function problemsOf(version, notes = notesOf(version), files = new Map()) {
  if (!notes) return [`Write what is new under "## ${version}" in ${book}.`]
  const { opening, highlights, more, fixed } = read(notes),
    problems = []
  const long = (text, limit) => {
    const { length } = plain(text.replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim())
    return length > limit && `It has ${length} characters, and ${limit} are enough.`
  }
  const check = (where, problem) => problem && problems.push(`${where}: ${problem}`)
  check(
    'Opening',
    !opening && `Write one sentence below "## ${version}" that says what people can do now.`,
  )
  check('Opening', long(opening, most.opening))
  if (!highlights.length && !more.length && !fixed.length) problems.push('Nothing is listed yet.')
  if (highlights.length > most.highlights)
    problems.push(
      `${highlights.length} highlights are too many. Keep ${most.highlights}, and move the others to "### Also new".`,
    )
  for (const { title, text, pictures } of highlights) {
    check(
      title,
      !text.replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim() && 'Say in two sentences what is better now.',
    )
    check(title, long(text, most.text))
    check(title, !pictures.length && 'It needs a picture. Take one with npm run release:picture.')
    for (const { alt, file } of pictures) {
      const own =
        file.startsWith(folder(version) + '/') &&
        path.posix.normalize(file) === file &&
        !/[\\?*\[\]]/.test(file)
      const disk = own && statSync(file, { throwIfNoEntry: false })
      const size = files.get(file)?.length ?? (disk && disk.isFile() && disk.size)
      check(title, !own && `${file} has to be in ${folder(version)}.`)
      check(title, own && !size && `${file} is not there.`)
      check(title, size > most.picture && `${file} is larger than 5 MB, and GitHub does not show it.`)
      check(title, !alt.trim() && `Say in the brackets what is on ${file}.`)
    }
  }
  for (const { title, text } of [...more, ...fixed]) check(title, long(text, most.entry))
  return problems
}

/** The few lines that an installed app shows before it updates. It has a link to the page. */
export function shortOf(notes) {
  const { opening, highlights, more, fixed } = read(notes)
  const shown = highlights.length ? highlights : [...more, ...fixed].slice(0, 5)
  const lines = shown.map((x) => '- ' + [x.icon, x.title].filter(Boolean).join(' '))
  return [opening && plain(opening), ...lines].filter(Boolean).join('\n')
}

/**
 * The page on GitHub. `downloads` is the line that says which file is for whom, and `from` where the
 * pictures are: the files of exactly this version.
 */
export function pageOf(version, downloads, { text = readFileSync(book, 'utf8'), from } = {}) {
  from ??= `https://raw.githubusercontent.com/zrg-team/fledgent/v${version}/`
  const { opening, highlights, more, fixed } = read(notesOf(version, text))
  const list = (title, entries) =>
    entries.length && [
      `### ${title}`,
      entries.map((x) => `- ${[x.icon, x.text].filter(Boolean).join(' ')}`).join('\n'),
    ]
  const all = versionsIn(text),
    before = all[all.indexOf(version) + 1]
  return [
    existsSync(coverOf(version)) && `![Fledgent ${version}](${coverOf(version)})`,
    opening && `## ${opening}`,
    downloads,
    ...highlights.flatMap((x) => [`### ${[x.icon, x.title].filter(Boolean).join(' ')}`, x.text]),
    ...(list('Also new', more) || []),
    ...(list('Fixed', fixed) || []),
    before && `[Every change since ${before}](${home}/compare/v${before}...v${version})`,
  ]
    .filter(Boolean)
    .join('\n\n')
    .replace(/(!\[[^\]]*\]\()(?=docs\/)/g, `$1${from}`)
}
