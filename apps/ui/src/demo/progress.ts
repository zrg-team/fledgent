import type { Client, Progress, Request } from '@fledgent/contracts'
import { sampleParts } from './apps'
import { answersOf, beginRun, comparison, endRun, openRuns, skillTest } from './runs'

const takes = 2600
/** Comparing takes longest, and its questions are worth a look. */
const compares = 8000
const files = 214
const bytes = 1.86e9
const long: readonly Request['op'][] = [
  'scan',
  'quickLearn',
  'costScan',
  'readDocuments',
  'checkSkills',
  'testSkills',
  'useApp',
  'storageChange',
  'storageClean',
  'memoryLook',
]
type Work = Pick<Progress, 'key' | 'op' | 'id' | 'since'> & { r: Request; end?: () => void }
const works = new Set<Work>()
/** What the user has ended before it was done. */
export const stopped = new WeakSet<Request>()
let last = 0

/** What a client is asked for. Each place has a run of its own, also a folder without a project. */
function asksOf(r: Request) {
  if (r.op === 'testSkills') return [{ agent: r.id, questions: skillTest('legacy-release', takes / 5) }]
  if (r.op !== 'memoryLook') return []
  return (r.place ? [r.place] : ['demo-0', 'marketing-site']).map((place) => ({
    agent: place.startsWith('demo-') ? place : null,
    questions: comparison(compares),
  }))
}

/** Sample requests are instant. Give the long ones the time a real history takes. */
export async function pretend(r: Request) {
  const op = r.op !== 'grow' || !r.now ? r.op : r.documents ? 'readDocuments' : 'quickLearn'
  if (op === 'memoryStop') for (const work of works) if (work.op === 'memoryLook') work.end!()
  if (!long.includes(op)) return
  const whole = op === 'checkSkills' || (r.op === 'costScan' && r.all) || !('id' in r)
  const work: Work = { key: String(++last), op, id: whole ? undefined : r.id, since: Date.now(), r }
  works.add(work)
  const asks = asksOf(r),
    client: Client = ('client' in r && r.client) || 'claude'
  for (const about of asks) beginRun({ ...about, op, client, auto: false, stop: () => work.end!() })
  await new Promise<void>((resolve) => {
    setTimeout(resolve, op === 'memoryLook' ? compares : takes)
    work.end = () => {
      stopped.add(r)
      resolve()
    }
  })
  for (const { agent } of asks) endRun(op, agent, stopped.has(r) ? 'stopped' : 'done')
  works.delete(work)
}
/** The comparison that runs now. */
export function comparing() {
  for (const { r, since } of works)
    if (r.op === 'memoryLook') return { r, since, run: runOf('memoryLook'), ...answersOf('memoryLook') }
  return undefined
}
const runOf = (op: Progress['op']) => openRuns().findLast((run) => run.op === op)?.id

export const pretended = () => [...works].map(figures)

function figures({ r, end: _, ...work }: Work): Progress {
  const part = Math.min(1, (Date.now() - work.since) / (takes * 0.85))
  if (r.op === 'useApp')
    return {
      ...work,
      ...sampleParts(r, part),
      phase: 'setup',
      agent: r.app,
      files: 0,
      of: 0,
      bytes: 0,
      total: 0,
      sessions: 0,
    }
  if (work.op === 'readDocuments')
    return {
      ...work,
      phase: part < 1 ? 'reading' : 'engine',
      files: Math.round(12 * part),
      of: 12,
      lines: Math.round(86 * part),
      bytes: 0,
      total: 0,
      sessions: 0,
    }
  if (work.op === 'memoryLook') {
    const { step, steps, run } = comparing()!
    const none = { files: 0, of: 0, bytes: 0, total: 0, sessions: 0 }
    const id = r.op === 'memoryLook' ? r.place : undefined
    return { ...work, ...none, id, phase: 'testing', step, steps, run }
  }
  if (work.op === 'testSkills')
    return {
      ...work,
      ...answersOf('testSkills'),
      phase: 'testing',
      run: runOf('testSkills'),
      agent: 'legacy-release',
      files: 0,
      of: 0,
      bytes: 0,
      total: 0,
      sessions: 0,
    }
  return {
    ...work,
    phase: part < 1 ? 'reading' : 'learning',
    files: Math.round(files * part ** 0.7),
    of: files,
    bytes: bytes * part,
    total: bytes,
    sessions: Math.round(38 * part ** 0.7),
  }
}
