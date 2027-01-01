import {
  clients,
  type Client,
  type Mismatch,
  type Request,
  type SyncLook,
  type SyncSide,
  type View,
} from '@fledgent/contracts'
import { folderAt } from './folders'
import { isInstalled } from './get'
import { sampleGuides } from './guides'

type Gap = Omit<Mismatch, 'status' | 'fate'>
type Settle = Extract<Request, { op: 'syncSolve' | 'syncUndo' | 'syncLeave' | 'syncAuto' | 'setUp' }>

const hour = 3600000
const now = Date.now()
const others = (has: Client[]) => clients.filter((c) => !has.includes(c))
const plain = { scope: 'project', safe: true, choice: false } as const

/** What only some of the sample files with instructions say. */
function guideGaps(id: string): Gap[] {
  const files = sampleGuides(id).files.filter((f) => f.scope === 'project')
  const rules = files.flatMap((f, n) =>
    (f.text ?? '').split('\n').flatMap((line, i) => {
      const text = line.startsWith('- ') && line.slice(2)
      if (!text || files.some((x) => x !== f && x.text?.includes(text))) return []
      const has = f.clients
      const side = { key: text, clients: has, places: [{ file: f.label, line: i + 1 }], text }
      return [{ side: { ...side, at: now - (n + 2) * 20 * hour }, id: `a${n}${i}`.padEnd(16, '0') }]
    }),
  )
  return rules.map(({ side, id }) => ({
    ...{ ...plain, id, area: 'instructions', state: 'missing', how: 'tell' },
    ...{ title: side.text, sides: [side], without: others(side.clients) },
  }))
}
/** Files that were changed at the same moment have no newer one, so the user says which one counts. */
export function fateOf(g: Gap): Mismatch['fate'] {
  if (g.area === 'servers') return 'leave'
  const [a, b] = g.sides.map((s) => s.at ?? 0)
  const isEven = g.choice && Math.abs(a! - b!) < 10000
  return isEven || (g.state === 'unread' && !g.safe) ? 'ask' : 'make'
}
/** Two skills whose copies have drifted apart. Nothing shows which one is right. */
function skillGap(
  name: string,
  scope: Gap['scope'],
  files: string[],
  n: number,
  ages: [number, number] = [30, 300],
): Gap {
  const side = (folder: string, has: Client[], hours: number): SyncSide => {
    const file = (scope === 'user' ? '~/' : '') + folder + '/skills/' + name
    return { key: file, clients: has, places: [{ file }], at: now - hours * hour }
  }
  return {
    ...{ id: `b${n}`.padEnd(16, '0'), area: 'skills', scope, state: 'differs', title: name, files },
    sides: [side('.claude', ['claude', 'opencode'], ages[0]), side('.agents', ['codex'], ages[1])],
    ...{ without: [], likely: { side: 0, why: 'later' }, how: 'tell', safe: false, choice: true },
    by: { newer: 0, most: 0, claude: 0, opencode: 0, codex: 1 },
  }
}
/** Servers that a client has, and that are not turned on for all of them. */
const serverGaps = (a: View): Gap[] =>
  (a.freehand?.routes ?? []).flatMap((r) => {
    const has = clients.filter((c) => c === r.origin)
    if (r.enabled || !has.length) return []
    return {
      ...{ ...plain, id: r.key.slice(0, 16), area: 'servers', scope: 'user', state: 'missing' },
      ...{ title: r.name, sides: [{ key: r.key, clients: has, places: [] }] },
      ...{ without: others(has), how: 'route' },
    }
  })
/** Some were folders that the setup has found, and those have differences of their own. */
const gapsOf = (a: View): Gap[] =>
  folderAt(a.root)?.gaps ?? [
    ...guideGaps(a.id),
    ...(a.kit?.skills.length
      ? [
          skillGap('component-guide', 'project', ['SKILL.md'], 0),
          skillGap('commit-messages', 'user', ['SKILL.md', 'examples.md'], 1),
          // Both came with the same checkout.
          skillGap('release-notes', 'project', ['SKILL.md'], 2, [90, 90]),
        ]
      : []),
    ...serverGaps(a),
  ]

/** The sample computer may have only some of the clients. Nothing is left where one has no other. */
function onlyHere(g: Gap): Gap[] {
  const sides = g.sides.flatMap((s) => {
    const own = s.clients.filter(isInstalled)
    return own.length ? { ...s, clients: own } : []
  })
  const without = g.without.filter(isInstalled)
  return sides.length > 1 || (sides.length && without.length) ? [{ ...g, sides, without }] : []
}

/** What the clients of a sample project do not have in common. */
export function alikeSample(a: View): SyncLook {
  const { solved = [], left = [] } = a.sync ?? {}
  const gaps = gapsOf(a)
    .flatMap(onlyHere)
    .map((g): Mismatch => {
      const status = left.includes(g.id) ? 'left' : solved.some((s) => s.id === g.id) ? 'solved' : 'open'
      return { ...g, fate: fateOf(g), status }
    })
  return { clients: clients.filter(isInstalled), same: folderAt(a.root)?.same ?? 2, gaps }
}

/** Solves, takes back or leaves something in a sample project. */
export function settleSample(a: View, r: Settle) {
  const sync = (a.sync ??= {})
  const turn = (key: string, enabled: boolean) => {
    const route = a.freehand?.routes?.find((x) => x.key === key)
    if (route) route.enabled = enabled
  }
  let count = 1
  if (r.op === 'syncAuto') {
    const { rule } = r
    sync.rule = rule
    // With a rule, what is there already is settled as well. A server waits for the user.
    const news = alikeSample(a).gaps.flatMap((g) => {
      const side = g.safe ? (g.likely?.side ?? 0) : g.choice && rule ? g.by?.[rule] : undefined
      if (g.status !== 'open' || g.fate !== 'make' || side === undefined) return []
      return [{ id: g.id, area: g.area, side: g.sides[side]!.key }]
    })
    if (rule) sync.solved = [...(sync.solved ?? []), ...news]
  } else if (r.op === 'syncSolve' || r.op === 'setUp') {
    const { gaps } = alikeSample(a),
      open = gaps.filter((g) => g.status === 'open')
    const chosen: { gap: string; side?: string }[] = r.picks ?? [],
      kept = 'left' in r ? (r.left ?? []) : [],
      free = open.filter((g) => ![...kept, ...chosen.map((p) => p.gap)].includes(g.id))
    const all = r.op === 'setUp' ? !!r.rest : !r.picks,
      ruled = (g: Gap) => (r.rest && g.choice ? g.by?.[r.rest] : undefined)
    const picks = [
      ...chosen,
      ...(all ? free : []).flatMap((g) => {
        const side = g.safe ? (g.likely?.side ?? 0) : ruled(g)
        return side === undefined ? [] : [{ gap: g.id, side: g.sides[side]!.key }]
      }),
    ]
    sync.left = [...(sync.left ?? []), ...kept]
    const news = picks.flatMap((p) => {
      const g = gaps.find((x) => x.id === p.gap)
      return g ? [{ id: g.id, area: g.area, side: p.side || g.sides[g.likely?.side ?? 0]!.key }] : []
    })
    for (const s of news) if (s.area === 'servers') turn(s.side, true)
    // The other side can count from now on.
    const isNew = (id: string) => news.some((s) => s.id === id)
    sync.solved = [...(sync.solved ?? []).filter((s) => !isNew(s.id)), ...news]
    sync.left = sync.left.filter((id) => !isNew(id))
    count = news.length
  } else if (r.op === 'syncUndo') {
    const isBack = (s: { id: string }) => r.gaps.includes(s.id)
    for (const s of sync.solved ?? []) if (isBack(s) && s.area === 'servers') turn(s.side, false)
    // Or the rule would solve it again.
    if (sync.rule) sync.left = [...(sync.left ?? []), ...r.gaps]
    sync.solved = sync.solved?.filter((s) => !isBack(s))
    count = r.gaps.length
  } else {
    sync.left = (sync.left ?? []).filter((id) => id !== r.gap)
    if (!r.back) sync.left.push(r.gap)
  }
  const title = r.op === 'syncLeave' ? gapsOf(a).find((g) => g.id === r.gap)?.title : String(count),
    rule = r.op === 'syncAuto' && (r.rule ? 'on' : 'off')
  const kind = r.op === 'syncLeave' && r.back ? 'syncLook' : r.op
  a.events.unshift({ at: Date.now(), rev: a.rev, kind, detail: rule || (title ?? '') })
}
