import {
  clients,
  type Client,
  type Request,
  type SessionFilter,
  type SessionQuery,
  type StorageDone,
  type StoragePart,
  type StorageParts,
  type StorageRow,
  type StoredIds,
  type StoredPage,
  type StoredSession,
  type TeamSessions,
} from '@fledgent/contracts'
import { teamOf } from '../features/team/store'

const day = 86400000
const now = Date.now()
const topics = [
  'liveList',
  'liveMigration',
  'liveFilters',
  'liveNotes',
  'storedLogin',
  'storedTests',
  'storedLinks',
]
const homes = ['atlas-demo', 'payments-api', 'notes-app'].map((name) => '~/Projects/' + name)
const other = '~/Projects/marketing-site'

/** Figures that look random and are the same at every start. */
const chance = (i: number) => (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1000) / 1000
const otherClients = clients.slice(1)

function session(i: number): StoredSession {
  const n = i % 5
  const otherClient = otherClients[Math.floor(chance(i + 9) * otherClients.length)]
  const client = chance(i + 3) < 0.6 ? clients[0] : (otherClient ?? clients[0])
  const old = Math.floor(chance(i) ** 2.2 * 96 * day) + i * 60000
  const helper = client === 'codex' && chance(i + 20) < 0.35
  const bytes = Math.round((helper ? 0.2 : 1.5 + chance(i + 7) ** 4 * 240) * 1e6)
  const folder = n === 4 ? other : null
  const key = 'demo-' + i.toString(16).padStart(8, '0')
  return {
    id: client + '/' + key,
    ...{ client, key, helper, folder, bytes, full: bytes },
    title: helper ? '{{demo.storedReview}}' : `{{demo.${topics[i % topics.length]}}}`,
    prompt: null,
    dir: folder ?? homes[n % 3],
    agent: folder ? null : 'demo-' + (n % 3),
    branch: n === 1 ? 'feature/filters' : 'main',
    started: now - old - 3600000,
    used: now - old,
    agents: helper ? 0 : Math.floor(chance(i + 5) * 6),
    packed: false,
    packs: client === 'claude' && old > 300000,
  }
}
let list = Array.from({ length: 340 }, (_, i) => session(i))
const spare: StoragePart[] = (
  [
    ['codex', 'programs', 4600e6, 2940e6, 1240],
    ['codex', 'pictures', 772e6, 0, 460],
    ['codex', 'cache', 96e6, 96e6, 310],
    ['claude', 'programs', 986e6, 0, 4],
    ['claude', 'temp', 410e6, 180e6, 96],
    ['claude', 'plugins', 121e6, 0, 830],
    ['opencode', 'cache', 277e6, 272e6, 5210],
    ['opencode', 'database', 31e6, 0, 3],
  ] as const
).map(([client, id, bytes, free, files]) => ({
  ...{ client, id, bytes, free, files },
  dirs: ['~/.' + client],
}))

function matches(q: SessionFilter & { own?: boolean }) {
  const words = q.text?.toLowerCase() ?? ''
  return list.filter(
    (s) =>
      (!q.agent || s.agent === q.agent) &&
      (!q.folder || s.folder === q.folder) &&
      (!q.client || s.client === q.client) &&
      (!q.before || s.used < q.before) &&
      (!q.after || s.used >= q.after) &&
      (!q.own || !s.helper) &&
      [s.title, s.dir, s.branch].join(' ').toLowerCase().includes(words),
  )
}
/** Of the sessions of a project, some were with the first members of its team. */
function withMember(s: StoredSession): StoredSession {
  const at = list.indexOf(s)
  const m = s.agent && at % 3 === 0 && teamOf(s.agent).members[(at / 3) % 4]
  return m && !s.helper ? { ...s, member: m.id, memberName: m.name } : s
}
const bytesOf = (all: StoredSession[]) => all.reduce((n, s) => n + s.bytes, 0)
const dayOf = (at: number) => {
  const d = new Date(at)
  return new Date(at - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

/** The disk of a computer that has been used for a while. */
export const sampleStorage = {
  async totals() {
    const rows = new Map<string, StorageRow>()
    for (const s of list) {
      const key = [dayOf(s.used), s.client, s.agent, s.folder, s.helper].join()
      const r = rows.get(key) ?? {
        ...{ day: dayOf(s.used), client: s.client, helper: s.helper },
        ...(s.agent ? { agent: s.agent } : { folder: s.folder ?? undefined }),
        ...{ sessions: 0, agents: 0, bytes: 0, used: 0, packed: 0, saved: 0, packs: 0, packBytes: 0 },
      }
      r.sessions++
      r.agents += s.agents
      r.bytes += s.bytes
      r.used = Math.max(r.used, s.used)
      if (s.packed) {
        r.packed++
        r.saved += s.full - s.bytes
      }
      if (s.packs) {
        r.packs++
        r.packBytes += s.bytes
      }
      rows.set(key, r)
    }
    return { at: Date.now(), rows: [...rows.values()] }
  },
  async parts(): Promise<StorageParts> {
    return { at: Date.now(), free: 218e9, total: 1000e9, parts: structuredClone(spare) }
  },
  async sessions(q: SessionQuery): Promise<StoredPage> {
    const all = matches(q)
      .map(withMember)
      .filter((s) => !q.member || (s.member ?? 'main') === q.member)
    const by = q.sort === 'new' ? 'used' : q.sort === 'old' ? 'old' : 'bytes'
    all.sort((a, b) => (by === 'old' ? a.used - b.used : b[by] - a[by]))
    const from = q.from ?? 0
    return {
      total: all.length,
      bytes: bytesOf(all),
      list: structuredClone(all.slice(from, from + q.count)),
    }
  },
  async team(agent: string, each: number): Promise<TeamSessions> {
    const { list } = await sampleStorage.sessions({ agent, own: true, sort: 'new', count: 500 })
    const all: TeamSessions = {}
    for (const s of list) {
      if (!s.member) continue
      const of = (all[s.member] ??= { total: 0, list: [] })
      if (of.total++ < each) of.list.push(s)
    }
    return all
  },
  async ids(q: SessionFilter): Promise<StoredIds> {
    const all = matches(q),
      packs = all.filter((s) => s.packs)
    return {
      ids: all.map((s) => s.id),
      bytes: bytesOf(all),
      packs: packs.length,
      packBytes: bytesOf(packs),
      packed: all.filter((s) => s.packed).length,
    }
  },
}

type Change = Extract<Request, { op: 'storageChange' | 'storageClean' }>
/** Does to the sample what the real change would do to the disk. */
export function changeStorage(r: Change): StorageDone {
  let done = 0,
    freed = 0
  const pack = (s: StoredSession) => {
    if (!s.packs) return
    const bytes = Math.round(s.full * 0.24)
    freed += s.bytes - bytes
    done++
    Object.assign(s, { bytes, packed: true, packs: false })
  }
  if (r.op === 'storageClean') {
    for (const p of spare)
      if (r.parts.some((x) => x.client === p.client && x.id === p.id)) {
        freed += p.free
        p.bytes -= p.free
        p.free = 0
      }
    if (r.pack) for (const s of list) if (s.used < r.pack) pack(s)
    return { done, freed, skipped: 0, failed: 0 }
  }
  const ids = new Set(r.ids)
  for (const s of list.filter((s) => ids.has(s.id))) {
    if (r.act === 'pack') pack(s)
    else if (r.act === 'unpack' && s.packed) {
      freed -= s.full - s.bytes
      done++
      Object.assign(s, { bytes: s.full, packed: false, packs: true })
    } else if (r.act === 'remove') {
      freed += s.bytes
      done++
    }
  }
  if (r.act === 'remove') list = list.filter((s) => !ids.has(s.id))
  return { done, freed, skipped: 0, failed: 0 }
}
/** The project of a session that comes into the app. */
export const storedSession = (client: Client, key: string) =>
  list.find((s) => s.client === client && s.key === key)
