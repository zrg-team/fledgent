import {
  type Client,
  clientFacts,
  clients,
  type StorageDone,
  type StoragePart,
  type StorageRow,
  type StoredIds,
  type StoredSession,
} from '@fledgent/contracts'
import type { Format, Translator } from '@fledgent/i18n'

/** Sizes in the largest unit that says something. */
export const sizeOf = (fmt: Format, n: number) => (n && n < 1e6 ? fmt.kilobytes(n) : fmt.bytes(n))

export type Sum = Omit<StorageRow, 'day' | 'client' | 'agent' | 'folder' | 'helper'>
export function sum(rows: StorageRow[]): Sum {
  const out = {
    ...{ sessions: 0, agents: 0, bytes: 0, used: 0 },
    packed: 0,
    saved: 0,
    packs: 0,
    packBytes: 0,
  }
  for (const r of rows) {
    out.sessions += r.sessions
    out.agents += r.agents
    out.bytes += r.bytes
    out.used = Math.max(out.used, r.used)
    out.packed += r.packed
    out.saved += r.saved
    out.packs += r.packs
    out.packBytes += r.packBytes
  }
  return out
}
/** A project, or else the folder that stands for it. */
export const placeOf = (r: { agent?: string | null; folder?: string | null }) =>
  r.agent ? 'agent:' + r.agent : r.folder ? 'folder:' + r.folder : ''

/** Compressed logs take about this share of their size, as measured with logs of Claude Code. */
const packedShare = 0.24
export const packers = clients.filter((c) => clientFacts[c].packs)
export const packSaves = (bytes: number) => bytes * (1 - packedShare)

export type Measure = 'bytes' | 'sessions'

/** What a user has marked. Without `rows` it is everything that matches the filters. */
export type Picked = {
  ids: ReadonlySet<string>
  bytes: number
  /** Those that can be compressed or put back. */
  packs: number
  packBytes: number
  packed: number
  rows?: ReadonlyMap<string, StoredSession>
}
export function pick(rows: ReadonlyMap<string, StoredSession>): Picked | undefined {
  if (!rows.size) return
  const list = [...rows.values()]
  const packs = list.filter((s) => s.packs)
  return {
    ids: new Set(rows.keys()),
    bytes: list.reduce((n, s) => n + s.bytes, 0),
    packs: packs.length,
    packBytes: packs.reduce((n, s) => n + s.bytes, 0),
    packed: list.filter((s) => s.packed).length,
    rows,
  }
}
export const pickAll = ({ ids, ...rest }: StoredIds): Picked => ({ ...rest, ids: new Set(ids) })

/** The parts of a client in four kinds, in the order of the bar. */
export const kinds = ['sessions', 'programs', 'short', 'other'] as const
export type Kind = (typeof kinds)[number]
export const kindOf = (id: StoragePart['id']): Kind =>
  id === 'programs' || id === 'plugins'
    ? 'programs'
    : id === 'temp' || id === 'cache' || id === 'left' || id === 'undo'
      ? 'short'
      : 'other'

export type Room = {
  client: Client
  sessions: Sum
  parts: StoragePart[]
  bytes: number
  free: number
}
/** What each client takes, the largest first. */
export const rooms = (rows: StorageRow[], parts: StoragePart[]): Room[] =>
  clients
    .map((client) => {
      const sessions = sum(rows.filter((r) => r.client === client)),
        own = parts.filter((p) => p.client === client)
      return {
        ...{ client, sessions, parts: own },
        bytes: own.reduce((n, p) => n + p.bytes, sessions.bytes),
        free: own.reduce((n, p) => n + p.free, 0),
      }
    })
    .filter((x) => x.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes)

/** How a change of the storage went, for the message about it. */
export function doneText(
  act: 'pack' | 'unpack' | 'remove' | 'clean',
  { done, freed, skipped, failed }: StorageDone,
  t: Translator,
  fmt: Format,
) {
  const rest = [
    skipped > 0 && t('storage.skipped', { count: skipped }),
    failed > 0 && t('storage.failed', { count: failed }),
  ]
  const size = sizeOf(fmt, Math.abs(freed))
  const what =
    act === 'clean'
      ? t('storage.done_clean', { size })
      : done > 0 || !rest.some(Boolean)
        ? t(`storage.done_${act}`, { count: done, size })
        : ''
  return [what, ...rest].filter(Boolean).join(' · ')
}
