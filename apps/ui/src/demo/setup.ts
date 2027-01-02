import {
  clients,
  type FolderLook,
  type FoundFolder,
  type MemoryPage,
  type Request,
  type View,
} from '@fledgent/contracts'
import { folderAt, folders, type Sample } from './folders'
import { shareMemory } from './memory'
import { fateOf, settleSample } from './sync'
import { changeMemory, sampleMemory as own, tidiesItself } from './tidy'

const nameOf = (path: string) => path.split('/').at(-1)!
const place = 'folder:'
const brief = ({ path, clients, sessions, used, notes }: Sample): FoundFolder => ({
  ...{ path, name: nameOf(path), clients, sessions, used, memories: notes.length },
})

/** Folders in which clients have worked, and that are no project. */
export const foundIn = (agents: View[]) =>
  folders.filter((f) => !agents.some((a) => a.root === f.path)).map(brief)

/** What a look at one of them shows. It takes about as long as on a computer. */
export async function lookIn(root: string, agents: View[]): Promise<FolderLook> {
  const f = folderAt(root),
    name = nameOf(root),
    memories: FolderLook['memories'] = {}
  await new Promise((resolve) => setTimeout(resolve, 120 + (f?.gaps.length ?? 0) * 2))
  for (const { clients } of f?.notes ?? []) for (const c of clients) memories[c] = (memories[c] ?? 0) + 1
  const gaps = (f?.gaps ?? []).map((g) => ({ ...g, fate: fateOf(g), status: 'open' as const }))
  return {
    ...{ root, name: name.toLowerCase().replace(/[^a-z0-9-]/g, '-'), memories, guides: f?.files ?? [] },
    agent: agents.find((a) => a.root === root)?.id,
    found: f ? brief(f) : { path: root, name, clients: [], sessions: 0, used: 0, memories: 0 },
    place: f?.notes.length ? place + root : undefined,
    sync: { clients: [...clients], same: f?.same ?? 0, gaps },
  }
}
/** The memories of these folders can be read, too. */
export const sampleMemory: typeof own = {
  ...own,
  async place(only, seen) {
    const list = only?.startsWith(place) ? folderAt(only.slice(place.length))?.notes : undefined
    return list ? ({ ...(await own.place())!, list } satisfies MemoryPage) : own.place(only, seen)
  },
}

/** Saves everything that the user has chosen while a project was added. */
export function setUpSample(a: View, r: Extract<Request, { op: 'setUp' }>) {
  for (const c of r.clients) a.profiles[c].state = 'ready'
  if (r.freehand !== undefined) a.settings = { ...a.settings, freehand: r.freehand }
  if (r.messages !== undefined) a.settings = { ...a.settings, messages: r.messages }
  if (r.onDemand !== undefined) a.settings = { ...a.settings, onDemand: r.onDemand ? 'all' : 'off' }
  if (r.instructions) a.policy.instructions = r.instructions
  if (r.sessions !== undefined) a.grow = { ...a.grow, sessions: r.sessions }
  settleSample(a, r)
  if (r.alike !== undefined) {
    shareMemory(a.id, r.alike)
    a.sync = { ...a.sync, share: r.alike, rule: r.alike ? r.rest : undefined }
  }
  if (!r.tidy) return
  changeMemory({ op: 'memoryAuto', place: a.id, on: true, language: r.tidy.language })
  a.memoryAuto = tidiesItself(a.id)
}
