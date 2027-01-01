import { clients, clientFacts } from '@fledgent/contracts'
import type { TeamMember, TeamLook, View } from '@fledgent/contracts'
import { roles, lessons, type Role } from './catalog'
import { PARTS, sprites, dyes } from './art'
import { defaultIcon } from '../../components/Brand'
import type { Task } from '../tasks/model'

// A skill has a concrete procedure and evidence to return. Members get their own snapshot.
const procedures: Record<string, string> = {
  'smallest-change':
    'Locate callers, public interfaces and the nearest regression test. Write the smallest failing example, change one behavior, run that example and its neighbors, then report the diff and risks.',
  'review-by-weight':
    'Compare the intended behavior with changed paths. Trace real inputs through each branch. Prioritize data loss and regressions, give file, line, trigger and expected outcome. Keep suggestions separate.',
  'read-like-a-stranger':
    'Start from the user-facing action without assuming hidden context. Follow the happy path and a failed first attempt. Note unclear requirements, irreversible steps and missing recovery.',
  'repeat-a-bug':
    'Capture versions, inputs and initial state. Reproduce twice, remove one step at a time, verify the minimal sequence and state expected versus actual results. Name the regression check.',
  'try-like-a-person':
    'Exercise first launch, keyboard and Escape, slow or missing data, long localized labels and interrupted saves. Record exact steps, screen size and observed result for each failure.',
  'every-state':
    'List loading, empty, populated, long content, disabled, denied and retry states. Check the primary action, focus order, feedback and next step in each.',
  'three-widths':
    'Compare the same flow at 400, 820 and 1440 pixels in both themes. Look for clipped controls, hidden focus and overlapping panels. Report the narrowest failing width.',
  'think-like-a-thief':
    'Map sensitive inputs and trust boundaries. Review documented authorization, validation, redaction and least privilege. Recommend defensive tests with synthetic data and no real credentials.',
  'way-back':
    'Write the release prerequisites, exact artifact, smoke check and rollback trigger. Verify backup compatibility and document recovery before any release action.',
  'one-thought-each':
    'Start with the outcome, use exact control labels, split unrelated actions, and verify every instruction against the product. Include an example and expected result.',
  'name-the-source':
    'Match each claim to a primary reference. Record date, URL or path and scope. Note conflicting evidence, confidence and remaining questions.',
  'measure-five-times':
    'Fix the workload and device. Separate cold from warm runs. Take five comparable readings before and after, report median, range, peak memory and any functional difference.',
  'one-update-at-a-time':
    'Record the current version and compatibility constraints. Update one dependency, inspect the lockfile and run the relevant tests. Stop at the first regression.',
  'show-the-query':
    'Specify dataset, filters, dates and units. Use a read-only query. Check missing and duplicated rows against a control total, then show a reproducible calculation.',
  'cut-into-days':
    'Break the goal into outcomes each testable in one day. Name dependencies, a completion check and a responsible role. Flag only decisions that need the user.',
  'quote-people':
    'Group feedback by user outcome. Count independent reports, preserve short anonymized excerpts, distinguish impact from frequency, and suggest a measurable fix.',
  'check-the-longest':
    'Keep placeholders and product names intact. Try the longest translations in narrow layouts, check plurals, dates and accessible labels, and list truncations.',
  'film-in-one-sentence':
    'State the intended audience, emotional turn and final image in one sentence. Map each shot to it, time the sequence and remove redundant beats.',
  'voices-first':
    'Check dialogue intelligibility on headphones and small speakers. Balance ambience, music and effects around speech. Report peaks, noise and any masked words.',
  'name-the-license':
    'Record creator, original URL, permitted use and attribution for every asset. Check dimensions and crop. Omit any asset with unclear usage rights.',
  'ready-to-print':
    'Check units, wall thickness, clearances and unsupported spans against the target machine. Inspect front, side and top views and flag parts needing a test print.',
  'one-message':
    'Identify one audience and the action they should take. Lead with a concrete outcome, support it with verifiable evidence, and cut unsupported claims.',
  'cost-each-month':
    'List recurring fees, variable units and usage windows. Compute a monthly range with stated assumptions, identify unused capacity and separate savings from one-off costs.',
  'example-first':
    'Begin with a minimal worked example. Explain why each step matters, show one common mistake and give the learner a quick check.',
  'prove-it-is-unused':
    'Trace imports, runtime lookups, packaging and user configuration. List evidence for each candidate. Verify behavior with tests before recommending removal.',
  'stop-the-damage':
    'Record the symptom and scope. Suggest a reversible containment step, isolate the cause with evidence and define recovery and regression checks.',
  'try-in-a-copy':
    'Name the hypothesis and success threshold. Use an isolated copy with synthetic inputs and a fixed time budget. Compare against a baseline and report negative results too.',
}
export function lesson(name: string) {
  return [lessons[name], procedures[name]].filter(Boolean).join('\n\n')
}
// Pin only servers that are already enabled for this project. A role never grants access.
const relevant: Record<string, readonly string[]> = {
  builder: ['codegraph', 'context7', 'codebase-memory'],
  reviewer: ['code-review-graph', 'gitmcp'],
  tester: ['codegraph', 'code-review-graph'],
  designer: ['svelte', 'astro-docs'],
  security: ['code-review-graph'],
  release: ['gitmcp', 'cloudflare-docs'],
  writer: ['markitdown', 'deepwiki'],
  researcher: ['exa', 'deepwiki', 'grep-app'],
  speed: ['codegraph', 'semble'],
  keeper: ['context7', 'gitmcp'],
  data: ['markitdown', 'hugging-face'],
  planner: ['basic-memory', 'obsidian'],
  helper: ['deepwiki'],
  translator: ['markitdown'],
  director: ['obsidian'],
  sound: ['hugging-face'],
  photographer: ['exa'],
  modeller: ['context7'],
  marketer: ['exa', 'markitdown'],
  numbers: ['markitdown'],
  teacher: ['microsoft-learn', 'deepwiki'],
  gardener: ['codegraph'],
  medic: ['codebase-memory', 'code-review-graph'],
  explorer: ['grep-app', 'context7'],
}
const reserved = ['you', 'unassigned', ...clients.flatMap((c) => [c, clientFacts[c].name.toLowerCase()])]
export function valid(name: string, members: TeamMember[]) {
  const normalized = name.trim().toLowerCase()
  return (
    !!normalized &&
    name.length <= 40 &&
    !/[@\r\n]/.test(name) &&
    !reserved.includes(normalized) &&
    !members.some((m) => m.name.toLowerCase() === normalized)
  )
}
export function available(name: string, members: TeamMember[]) {
  const base =
    name
      .replace(/[@\r\n]/g, '')
      .trim()
      .slice(0, 34) || 'Bit'
  let choice = base
  for (let n = 2; !valid(choice, members); n++) choice = base + ' ' + n
  return choice
}
export const roleOf = (id: string) => roles.find((r) => r.role === id)
export const uniform = (r: Role, mixed = false): TeamLook => ({
  ...r.look,
  shape: mixed ? r.shape : undefined,
})
export function make(
  r: Role | undefined,
  members: TeamMember[],
  project: View,
  mixed = false,
): TeamMember {
  const own = r?.skills ?? []
  const texts = Object.fromEntries(own.map((id) => [id, lesson(id)]))
  const pins = (project.freehand?.routes ?? [])
    .filter(
      (server) => server.enabled && server.preset && r && relevant[r.role]?.includes(server.preset),
    )
    .map((s) => s.name)
  const base = {
    prompt: r?.prompt ?? '',
    always: r?.always ?? [],
    skills: { project: true, own, off: [], texts },
    servers: {
      project: true,
      own: [...new Set(pins)],
      off: [],
      right: 'ask' as const,
      rights: {},
      tools: {},
    },
  }
  const look = r ? uniform(r, mixed) : randomLook(project, members)
  return {
    ...base,
    base,
    role: r?.role ?? 'blank',
    title: r?.title ?? '',
    id: 'm-' + crypto.randomUUID(),
    name: available(r?.name ?? 'Bit', members),
    defaults: (r?.role ?? 'blank') + '@1',
    look: twin(look, members, project) ? randomLook(project, members) : look,
    memory: { mode: 'reads' },
  }
}

export const twin = (l: TeamLook, list: TeamMember[], p: View) => {
  const same = (a: TeamLook, b: TeamLook, fields: (keyof TeamLook)[]) =>
    fields.filter((k) => (a[k] ?? 'none') === (b[k] ?? 'none')).length
  const shape = (a: TeamLook) => a.shape ?? p.icon?.shape ?? defaultIcon(0).shape
  return list.find(({ look }) => {
    const common = same(l, look, ['hat', 'outfit', 'glasses', 'main'])
    return shape(l) === shape(look)
      ? common > 2 ||
          (same(l, look, ['hat', 'glasses', 'face']) === 3 &&
            (!l.hat || l.hat === 'none' || l.top === look.top))
      : common > 3
  })
}
const distance = (a: string, b: string) =>
  [1, 3, 5].reduce(
    (n, i) => n + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)),
    0,
  )
export function randomLook(p: View, others: TeamMember[], mix = false) {
  const choose = (a: string[]) => a[Math.floor(Math.random() * a.length)]
  const piece = (slot: keyof typeof PARTS, chance: number) =>
    Math.random() < chance ? choose(Object.keys(PARTS[slot]).filter((k) => k !== 'none')) : undefined
  const colors = dyes.filter((x) => distance(x, (p.icon ?? defaultIcon(0)).color) > 130)
  let l: TeamLook = {}
  for (let n = 0; n < 60; n++) {
    const main = choose(colors)
    l = {
      main,
      detail: choose(colors.filter((c) => distance(main, c) > 150)),
      top: Math.random() < 0.5 ? main : choose(colors),
      hat: piece('hat', 0.88),
      outfit: piece('outfit', 1),
      glasses: piece('glasses', 0.42),
      face: piece('face', 0.26),
      neck: piece('neck', 0.4),
      back: piece('back', 0.2),
      right: piece('right', 0.72),
      left: piece('left', 0.2),
      shape: mix ? choose(Object.keys(sprites)) : undefined,
    }
    if (l.right === 'laptop' || l.left === 'laptop') l.left = undefined
    if (!l.hat && !l.glasses && !l.face) l.hat = piece('hat', 1)
    if (!twin(l, others, p)) break
  }
  return l
}
const match: Record<string, RegExp> = {
  tester: /test|qa|coverage|regression/i,
  reviewer: /review|audit/i,
  designer: /design|interface|layout|\bui\b|ux|theme/i,
  speed: /speed|memory usage|optimi|performance|latency/i,
  writer: /docs?|guide|readme|copywriting/i,
  release: /ship|release|deploy/i,
  translator: /i18n|translat|locale/i,
  medic: /broken|incident|crash/i,
  security: /security|privacy|permissions/i,
  builder: /implement|build|fix|code|feature|refactor|files/i,
  planner: /plan|schedule/i,
  researcher: /research|investigate/i,
  data: /sql|database|data/i,
  photographer: /picture|photo|image/i,
  sound: /voice|audio|sound/i,
  modeller: /3d|print/i,
  marketer: /launch|campaign/i,
  numbers: /budget|cost/i,
  teacher: /tutorial|explain/i,
  keeper: /dependenc|upgrade/i,
  gardener: /clean|unused/i,
  explorer: /experiment|explore/i,
  director: /film|video/i,
  helper: /support|feedback/i,
}
export function matches(task: Task, members: TeamMember[]) {
  const words = [task.tags.join(' '), task.title, task.description.slice(0, 400)]
  const weight = (m: TeamMember) =>
    words.reduce(
      (n, text, i) =>
        n +
        (match[m.role]?.test(text) ||
        [m.title, ...m.skills.own].some((x) => x && text.toLowerCase().includes(x.toLowerCase()))
          ? [8, 4, 1][i]
          : 0),
      0,
    )
  return (
    members
      .map((m) => ({ name: m.name, weight: weight(m) }))
      .filter((x) => x.weight)
      .sort((a, b) => b.weight - a.weight)[0]?.name ?? ''
  )
}
