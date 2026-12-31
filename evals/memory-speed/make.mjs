// Made-up memories of many projects, in the folders and in the form in which each client keeps them.
import fs from 'node:fs'
import { availableParallelism } from 'node:os'
import path from 'node:path'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { noteFile } from '../home.mjs'

const WORDS =
  `release deploy config index store map version translate search button window agent session memory limit
  budget price token stream folder branch merge commit test suite layout color theme graph node edge cache
  key secret path route page panel list row filter sort query table column schema user friend team tester
  designer writer build binary target cargo script style font icon image picture sound video frame scroll
  drag drop click press hover focus event timer clock second minute hour day week month year Monday Friday
  review approve reject undo redo save load open close start stop pause resume install update remove error
  warning notice hint label title text word letter line chapter Größe Übergang café naïve tiếng Việt đường
  phố trả lời không dùng`.split(/\s+/)
const KINDS = ['user', 'feedback', 'project', 'reference']
const DAY = 86400000

/** The same numbers for the same seed, so every run has the same notes. */
function dice(seed) {
  let s = seed * 7919 + 13
  const next = () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 2 ** 32
  }
  const from = (a, b) => a + Math.floor(next() * (b - a + 1))
  return { next, from, of: (list) => list[from(0, list.length - 1)] }
}
const many = (count, make) => Array.from({ length: count }, (_, i) => make(i))
function sentence(d, words) {
  const text = many(words, () => d.of(WORDS)).join(' ')
  return text[0].toUpperCase() + text.slice(1)
}
/** Paragraphs, lists, reasons and commands, as clients write them. */
function body(d) {
  const part = () => {
    const kind = d.next()
    if (kind < 0.6) return many(d.from(1, 4), () => sentence(d, d.from(5, 16)) + '.').join(' ')
    if (kind < 0.8) return many(d.from(2, 5), () => '- ' + sentence(d, d.from(3, 9))).join('\n')
    if (kind < 0.9) return `**Why:** ${sentence(d, 9)}. See \`${d.of(WORDS)}\`.`
    return '```\n' + sentence(d, 6) + '\n```'
  }
  return many(d.from(1, 6), part).join('\n\n')
}

/** Writes files with the day on which they were changed. */
function files(base) {
  const now = Date.now()
  let count = 0
  const put = (file, text, days) => {
    const at = path.join(base, file)
    fs.mkdirSync(path.dirname(at), { recursive: true })
    fs.writeFileSync(at, text)
    const time = (now - days * DAY - 3600000) / 1000
    fs.utimesSync(at, time, time)
  }
  /** Notes that lead to each other. */
  const folder = (dir, d, names) => {
    for (const name of names) {
      let text = body(d)
      for (let i = d.of([0, 0, 1, 2]); i > 0; i--) text += `\n\nSee [[${d.of(names)}]].`
      const title = sentence(d, 8)
      put(`${dir}/${name}.md`, noteFile({ name, kind: d.of(KINDS), title, text }), d.from(0, 70))
      count++
    }
  }
  return { put, folder, count: () => count }
}
/** Four of five projects keep their notes in the folder of Claude Code, the others in the one of Fledgent. */
function project({ put, folder }, i, { roots, ids, notes, members, own }) {
  const d = dice(i + 1)
  const dir =
    i % 5 === 4
      ? `state/memory/projects/${ids[i]}`
      : `home/.claude/projects/${roots[i].replace(/[^a-zA-Z0-9]/g, '-')}/memory`
  const names = many(notes, (n) => `${d.of(WORDS)}-${n}`.toLowerCase().replace(/[^a-z0-9-]/g, 'x'))
  folder(dir, d, names)
  const line = (name) => `- [${sentence(d, 3)}](${name}.md) — ${sentence(d, 6)}`
  const listed = names.filter(() => d.next() < 0.85)
  put(`${dir}/MEMORY.md`, listed.map(line).join('\n') + '\n', 3)
  const mine = many(own, (n) => `own-${n}`)
  for (let m = 0; m < members; m++) folder(`${dir}/members/m${m}`, d, mine)
}
/** What counts for all projects, and what Codex keeps in files of its own. */
function shared({ put }, { roots }) {
  const d = dice(5)
  put('home/.claude/CLAUDE.md', '# Rules\n\nBe short.\n', 1)
  put('home/.codex/AGENTS.md', '# Codex\n\nAnswer briefly.\n', 1)
  for (let i = 0; i < 8; i++) put(`home/.claude/rules/r${i}.md`, body(d) + '\n', i)
  const task = (i) =>
    `# Task Group: ${sentence(d, 4)}\napplies_to: cwd=${roots[i % roots.length]}\n\n## Task 1\n\n${body(d)}\n`
  put('home/.codex/memories_v2/MEMORY.md', many(40, task).join('\n'), 5)
}

/**
 * Writes `notes` for each project, and `own` ones for each of its `members`. `roots` are the folders of
 * the projects and `ids` their names in the app. Resolves with the number of notes.
 */
export async function make(base, size) {
  const parts = Math.min(8, availableParallelism())
  const one = (part) =>
    new Promise((done, fail) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { base, size, part, parts } })
      worker.on('message', done).on('error', fail)
    })
  const counts = await Promise.all(many(parts, one))
  return counts.reduce((a, b) => a + b)
}
if (!isMainThread) {
  const { base, size, part, parts } = workerData
  const to = files(base)
  if (part === 0) shared(to, size)
  for (let i = part; i < size.roots.length; i += parts) project(to, i, size)
  parentPort.postMessage(to.count())
}

/** Where all of it is, as the app says it to the memory program. */
export function where(h, roots, ids) {
  const [claude, codex] = [path.join(h.base, 'home/.claude'), path.join(h.base, 'home/.codex')]
  return {
    ...{
      home: path.join(h.base, 'home'),
      neutral: [],
      kept: path.join(h.base, 'state/memory'),
      told: [],
    },
    ...{ claude, claudeState: path.join(h.base, 'home/.claude.json'), claudeOn: true, claudeDir: null },
    ...{ codex, codexDir: path.join(codex, 'memories_v2'), codexOn: true },
    ...{ opencode: h.dir('home/.config/opencode'), opencodeClaude: path.join(claude, 'CLAUDE.md') },
    projects: roots.map((root, i) => ({ id: ids[i], root, base: root, share: true, off: false })),
  }
}
