import {
  clients,
  type Client,
  type Mismatch,
  type Request,
  type SyncLook,
  type SyncSide,
  type View,
} from '@fledgent/contracts'
import { sampleGuides } from './guides'

type Gap = Omit<Mismatch, 'status'>
type Settle = Extract<Request, { op: 'syncSolve' | 'syncUndo' | 'syncLeave' }>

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
/** Two skills whose copies have drifted apart. Nothing shows which one is right. */
function skillGap(name: string, scope: Gap['scope'], files: string[], n: number): Gap {
  const side = (folder: string, has: Client[], hours: number): SyncSide => {
    const file = (scope === 'user' ? '~/' : '') + folder + '/skills/' + name
    return { key: file, clients: has, places: [{ file }], at: now - hours * hour }
  }
  return {
    ...{ id: `b${n}`.padEnd(16, '0'), area: 'skills', scope, state: 'differs', title: name, files },
    sides: [side('.claude', ['claude', 'opencode'], 30), side('.agents', ['codex'], 300)],
    ...{ without: [], likely: { side: 0, why: 'later' }, how: 'tell', safe: false, choice: true },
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
const gapsOf = (a: View): Gap[] => [
  ...guideGaps(a.id),
  ...(a.kit?.skills.length
    ? [
        skillGap('component-guide', 'project', ['SKILL.md'], 0),
        skillGap('commit-messages', 'user', ['SKILL.md', 'examples.md'], 1),
      ]
    : []),
  ...serverGaps(a),
]

/** What the clients of a sample project do not have in common. */
export function alikeSample(a: View): SyncLook {
  const { solved = [], left = [] } = a.sync ?? {}
  const gaps = gapsOf(a).map((g): Mismatch => {
    const status = left.includes(g.id) ? 'left' : solved.some((s) => s.id === g.id) ? 'solved' : 'open'
    return { ...g, status }
  })
  return { clients: [...clients], same: 2, gaps }
}

/** Solves, takes back or leaves something in a sample project. */
export function settleSample(a: View, r: Settle) {
  const sync = (a.sync ??= {})
  const turn = (key: string, enabled: boolean) => {
    const route = a.freehand?.routes?.find((x) => x.key === key)
    if (route) route.enabled = enabled
  }
  let count = 1
  if (r.op === 'syncSolve') {
    const open = alikeSample(a).gaps.filter((g) => g.status === 'open')
    const picks =
      r.picks ?? open.filter((g) => g.safe || (r.rest && g.choice)).map((g) => ({ gap: g.id, side: '' }))
    const news = picks.flatMap((p) => {
      const g = open.find((x) => x.id === p.gap)
      return g ? [{ id: g.id, area: g.area, side: p.side || g.sides[g.likely?.side ?? 0]!.key }] : []
    })
    for (const s of news) if (s.area === 'servers') turn(s.side, true)
    sync.solved = [...(sync.solved ?? []), ...news]
    count = news.length
  } else if (r.op === 'syncUndo') {
    const isBack = (s: { id: string }) => r.gaps.includes(s.id)
    for (const s of sync.solved ?? []) if (isBack(s) && s.area === 'servers') turn(s.side, false)
    sync.solved = sync.solved?.filter((s) => !isBack(s))
    count = r.gaps.length
  } else {
    sync.left = (sync.left ?? []).filter((id) => id !== r.gap)
    if (!r.back) sync.left.push(r.gap)
  }
  const title = r.op === 'syncLeave' ? gapsOf(a).find((g) => g.id === r.gap)?.title : String(count)
  const kind = r.op === 'syncLeave' && r.back ? 'syncLook' : r.op
  a.events.unshift({ at: Date.now(), rev: a.rev, kind, detail: title ?? '' })
}
