// Assemble the release entirely in memory. The preview and the real push use the same plan.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { illustration } from './cover.mjs'
import { areaOf, book, folder, notesChanges, notesOf, problemsOf, read, versionsIn } from './notes.mjs'
import { pictures } from './picture.mjs'
import { isNewer, isReleaseVersion } from './version.mjs'

function git(...args) {
  const result = spawnSync('git', args, { encoding: 'utf8' })
  return result.status === 0 ? result.stdout.trim() : ''
}

export function lastTag() {
  return git('tag', '--merged', 'HEAD', '--sort=-version:refname', '--list', 'v*')
    .split('\n')
    .map((tag) => tag.slice(1))
    .find(isReleaseVersion)
}

/** Use subjects of committed product changes only. Never turn a commit into a link, image or HTML. */
function fromHistory(previous) {
  const range = previous ? `refs/tags/v${previous}..HEAD` : 'HEAD'
  const log = git('log', '--no-merges', '--format=%s', range, '--', 'apps', 'engines', 'packages')
  const more = new Set(),
    fixed = new Set()
  for (const subject of log.split('\n')) {
    if (/^(chore|build|ci|docs|style|test|refactor|release|revert|fixup!|squash!)\b/i.test(subject))
      continue
    const line = subject
      .replace(/^(feat|fix|perf)(\([^)]*\))?!?:\s*/i, '')
      .replace(/\s*\(t-\d+(, t-\d+)*\)$/i, '')
      .replace(/[<>[\]*_`\\]/g, '')
      .trim()
    if (!line) continue
    const text = line[0].toUpperCase() + line.slice(1)
    const list = /^(fix(es|ed)?|repair|restore|prevent)\b/i.test(subject) ? fixed : more
    list.add(text.length > 175 ? text.slice(0, 172) + '…' : text.replace(/([^.!?])$/, '$1.'))
  }
  const section = (heading, entries) =>
    entries.size &&
    `### ${heading}\n\n` +
      [...entries]
        .slice(0, 12)
        .map((line) => `- **${line}**`)
        .join('\n')
  return [section('Also new', more), section('Fixed', fixed)].filter(Boolean).join('\n\n')
}

/** The most specific demo view comes first. */
const views = [
  [
    /\b(git|source control|which agent changed)\b/i,
    'running',
    'Local changes grouped by session',
    'changes',
  ],
  [
    /\b(instructions?|CLAUDE\.md|AGENTS\.md)\b/i,
    'instructions',
    'Project instructions compared across clients',
    'compare',
  ],
  [/\b(memor(y|ies)|remember)\b/i, 'memory', 'The memory map of a sample project'],
  [/\b(tasks?|boards?|checklists?)\b/i, 'tasks', 'The project task board'],
  [/\b(team|members?)\b/i, 'team', 'Members of a sample team', 'team'],
  [/\b(running|map|containers?|docker|CI)\b/i, 'running', 'The Running map of a sample project'],
  [/\b(sessions?|terminals?|messages?)\b/i, 'agentTerminals', 'Project sessions'],
  [/\b(results?|images?|gallery)\b/i, 'results', 'Results of a sample project'],
  [/\b(files?|folders?)\b/i, 'files', 'The project file tree'],
  [/\b(skills?|learning)\b/i, 'skills', 'Project skills'],
  [/\b(costs?|prices?|tokens?)\b/i, 'costs', 'Project costs'],
  [/\b(productivity)\b/i, 'productivity', 'Project productivity'],
]
function view(title, text) {
  const match = (words) => views.find(([pattern]) => pattern.test(words))
  const [, tab, alt, scene] = match(title) ?? match(text) ?? []
  if (tab === 'memory' && /\b(members?|team)\b/i.test(title + ' ' + text))
    return { tab, scene: 'members', alt: 'The Members filter on the memory map' }
  return { tab, alt, scene }
}

function complete(notes, previous) {
  let { opening, highlights, more, fixed } = read(notes)
  if (!highlights.length && !more.length && !fixed.length) {
    const changes = fromHistory(previous)
    if (!changes)
      throw Error('No product changes found. Commit the app changes or add a line to CHANGELOG.md.')
    notes = [opening, changes].filter(Boolean).join('\n\n')
    ;({ more, fixed } = read(notes))
  }
  if (!highlights.length) {
    // Promote one item per screen. The remaining bullets keep their category and order.
    const seen = new Set()
    const fixes = fixed.length,
      additions = more.length
    const promote = (item) => {
      const { tab, scene } = view(item.title, item.text)
      const topic =
        scene === 'changes'
          ? 'Source control'
          : tab === 'agentTerminals'
            ? 'Sessions'
            : tab
              ? tab[0].toUpperCase() + tab.slice(1)
              : 'Project updates'
      if (seen.has(topic) || highlights.length >= 3) return true
      seen.add(topic)
      const detail = item.text.match(/^\*\*.+?\*\*\s+(.+)$/)?.[1]
      highlights.push({
        icon: item.icon ?? areaOf(item.title, item.text)[1],
        title: detail ? item.title : topic,
        text: detail ?? item.text.replace(/^\*\*(.+)\*\*$/, '$1'),
      })
      return false
    }
    if (more.length) more = more.filter(promote)
    else fixed = fixed.filter(promote)
    if (!opening) {
      const topics = new Intl.ListFormat('en').format([...seen])
      const extra = fixes && additions ? ` and ${fixes} ${fixes === 1 ? 'fix' : 'fixes'}` : ''
      opening = seen.has('Project updates')
        ? `This release includes ${additions + fixes} ${additions + fixes === 1 ? 'change' : 'changes'} to Fledgent.`
        : `Explore ${additions ? 'updates' : 'fixes'} to ${topics}${extra}.`
    }
    const list = (title, items) =>
      items.length &&
      '### ' +
        title +
        '\n\n' +
        items.map((x) => '- ' + [x.icon, x.text].filter(Boolean).join(' ')).join('\n')
    notes = [
      opening,
      ...highlights.map((x) => `### ${x.icon} ${x.title}\n\n${x.text}`),
      list('Also new', more),
      list('Fixed', fixed),
    ]
      .filter(Boolean)
      .join('\n\n')
  }
  if (!opening) {
    const first = highlights[0]
    const summary = first.text.split(/(?<=[.!?])\s|\n/)[0].replace(/\*\*|`/g, '')
    const sentence =
      summary && summary.length < 139 && !summary.startsWith('![')
        ? summary
        : first.title.length < 139
          ? first.title
          : 'See what changed in Fledgent'
    notes = sentence.replace(/([^.!?])$/, '$1.') + '\n\n' + notes
  }
  return notes
}

async function illustrate(version, notes, files) {
  const parts = notes.split(/^(?=### )/m)
  const requests = []
  for (const [i, part] of parts.entries()) {
    if (!i) continue
    const [item] = read(part).highlights
    if (!item) continue
    if (requests.length >= 3) break
    const { title, text, pictures: links } = item
    const missing = links.filter(
      ({ file }) => file.startsWith(folder(version) + '/') && !existsSync(file),
    )
    if (links.length && !missing.length) continue
    const shot = view(title, text.replace(/!\[.*?\]\(.*?\)/g, ''))
    requests.push({ i, title, text, missing, shot })
  }
  const shots = requests.filter((x) => x.shot.tab)
  if (shots.length && existsSync('apps/ui/src/main.tsx')) {
    try {
      console.log('Taking pictures of the sample project…')
      const images = await pictures(shots.map((x) => x.shot))
      shots.forEach((x, i) => {
        const image = images[i]
        if (image.status === 'fulfilled') x.image = image.value
        else
          console.warn(`Using an illustration for "${x.title}". ${image.reason.message.split('\n')[0]}`)
      })
    } catch (error) {
      console.warn('Using release illustrations instead. ' + error.message.split('\n')[0])
    }
  }
  for (const { i, title, text, missing, shot, image } of requests) {
    const base = `${folder(version)}/highlight-${i}`
    const ext = image ? '.webp' : '.svg'
    let path = base + ext
    for (let n = 2; existsSync(path); n++) path = base + '-' + n + ext
    const alt = image ? shot.alt : title.replace(/[\[\]]/g, '')
    const link = `![${alt}](${path})`
    files.set(path, image ?? illustration(version, areaOf(title, text)[2], title))
    if (!missing.length) parts[i] = parts[i].trimEnd() + '\n\n' + link + '\n\n'
    else
      for (const item of missing) parts[i] = parts[i].replace(`![${item.alt}](${item.file})`, () => link)
  }
  return parts.join('').trim()
}

export async function prepareNotes(version, previous) {
  const original = readFileSync(book, 'utf8')
  const [top] = versionsIn(original)
  // Only a version between the last published one and this one can be an unfinished draft.
  const carry =
    previous &&
    top &&
    isNewer(top, previous) &&
    isNewer(version, top) &&
    !git('tag', '--list', 'v' + top) &&
    notesOf(version, original) === undefined
  const source = carry ? top : version
  let notes = notesOf(source, original) ?? ''
  // Drop the unedited placeholder from earlier versions of release:notes.
  notes = notes
    .replace(
      /^### (?:✨ )?Name of the best new thing\n+Two sentences: what is better now, and for whom\.\n+!\[What is on the picture\]\([^)]+\)\s*/m,
      '',
    )
    .trim()
  if (carry) notes = notes.replaceAll(folder(source) + '/', folder(version) + '/')
  const files = new Map()
  notes = await illustrate(version, complete(notes, previous), files)
  const section = `## ${version}\n\n${notes}\n\n`
  const parts = original.split(/^(?=## )/m)
  const at = parts.findIndex((part) => part.split('\n')[0].trim() === '## ' + source)
  if (at >= 0) parts[at] = section
  else if (parts.length === 1 && !parts[0].startsWith('## ')) parts.push('\n\n' + section)
  else parts.splice(parts[0].startsWith('## ') ? 0 : 1, 0, section)
  for (const [file, data] of notesChanges(version, parts.join(''))) files.set(file, data)
  const ready = notesOf(version, files.get(book) ?? original)
  return { original, files, notes: ready, problems: problemsOf(version, ready, files) }
}
