import { maxRounds, type Progress, type Request } from '@fledgent/contracts'
import type { Text, Translator } from '@fledgent/i18n'
import type { Outcome, Page } from '../../app/context'

type Op = Request['op']
/** Long work that this window has asked for. */
export type Started = { op: Op; id?: string; since: number }
/** Work that runs now. Until the first figures arrive only its name is known. */
export type Work = Progress

export type Notice = {
  key: number
  at: number
  /** The agent it is about. */
  id?: string
  op?: Op
  /** A function, because the user can change the language later. */
  say: (t: Translator) => string
  /** Why the work failed. */
  failed?: Text
  /** What learning led to, for the dialog with the result. */
  outcome?: Outcome
  /** What else a click does, and the words for it. */
  open?: { label: (t: Translator) => string; run: () => void }
  /** Takes it back. It has a button of its own, because a click on the message only hides that. */
  undo?: () => void
  /** A newer message on the same topic takes the place of this one. */
  topic?: string
  /** Someone waits for an answer of the user. */
  asks?: boolean
  /** The work has only just started. */
  started?: boolean
  unread?: boolean
  /** How long it stays in view, in milliseconds. */
  stays?: number
}

const titles = {
  scan: 'scan',
  quickLearn: 'learn',
  readDocuments: 'documents',
  distill: 'draft',
  sleep: 'draft',
  answers: 'draft',
  drive: 'drive',
  testSkills: 'testSkills',
  testDrafts: 'testDrafts',
  costScan: 'costs',
  checkSkills: 'checkSkills',
  useApp: 'app',
  storageChange: 'storage',
  storageClean: 'clean',
  memoryLook: 'tidy',
} as const satisfies Partial<Record<Op, string>>
const named = (op: Op): op is keyof typeof titles => op in titles

/** What the work is for, in words. */
export const titleOf = (op: Op) => (t: Translator) =>
  t(`notices.title_${named(op) ? titles[op] : 'scan'}`)

/** The page where the user can go on after the work. */
export function pageOf(op?: Op, id?: string): Page | undefined {
  if (!id)
    return op === 'costScan'
      ? 'machineCosts'
      : op === 'memoryLook'
        ? 'machineMemory'
        : op === 'storageChange' || op === 'storageClean'
          ? 'machineStorage'
          : undefined
  switch (op) {
    case 'readDocuments':
    case 'testDrafts':
      return 'documents'
    case 'distill':
    case 'sleep':
    case 'answers':
    case 'drive':
      return 'studio'
    case 'testSkills':
      return 'grown'
    case 'checkSkills':
      return 'skills'
    case 'costScan':
      return 'costs'
    case 'useApp':
      return 'agentApps'
    case 'memoryLook':
      return 'memory'
    default:
      return 'home'
  }
}

/** Work whose page shows how it goes. */
const seen: readonly Op[] = ['readDocuments', 'testDrafts', 'testSkills', 'drive', 'memoryLook']
/** The page with every skill on its way shows all that changes one of them. */
const grows: readonly Op[] = [
  'readDocuments',
  'documentDraft',
  'testDrafts',
  'stopTests',
  'testSkills',
  'quickLearn',
  'drive',
  'resolve',
  'review',
  'grow',
  'rollback',
  'removeSkill',
]
/** On that page nobody has to be told that it has begun. */
export const showsItself = (op: Op, id: string | undefined, page: Page) =>
  (seen.includes(op) && pageOf(op, id) === page) || (page === 'grown' && grows.includes(op))

/** Whether a click on the message leads somewhere. */
export const leads = (n: Notice) => !!(n.open || n.outcome || pageOf(n.op, n.id))

/** The share that is done, or undefined while the amount of work is unknown. */
export function share(w: Work) {
  if (w.phase === 'testing') {
    const part = w.steps ? w.step! / w.steps : undefined
    // It can end after any round, so it only ever moves forward.
    return part !== undefined && w.round ? (w.round - 1 + part) / maxRounds : part
  }
  if (w.phase === 'setup') return w.steps ? w.step! / w.steps : undefined
  if (w.op === 'readDocuments') return w.of ? w.files / w.of : undefined
  if (!w.total || w.phase === 'finding' || w.phase === 'engine') return undefined
  const part = w.phase === 'learning' ? 1 : w.bytes / w.total
  return w.step && w.steps ? (w.step - 1 + part) / w.steps : part
}
export function percent(w: Work) {
  const part = share(w)
  return part === undefined ? undefined : Math.floor(part * 100)
}

/** The app reads sessions often and mostly in a moment. Only the slow readings are shown. */
const moment = 1000

/** Puts what this window asked for first, and adds it as long as it has no figures yet. */
export function merge(found: Progress[], started: Started[]): Work[] {
  const mine = (w: Progress) => !w.auto && started.some((s) => s.id === w.id)
  const waiting = started
    .filter((s) => !found.some((w) => !w.auto && w.id === s.id))
    .map(({ op, id, since }): Work => {
      const none = { files: 0, of: 0, bytes: 0, total: 0, sessions: 0 }
      return { key: 'new' + (id ?? ''), op, id, since, phase: 'finding', ...none }
    })
  const shown = found.filter((w) => mine(w) || Date.now() - w.since > moment)
  return [...waiting, ...shown.filter(mine), ...shown.filter((w) => !mine(w))]
}
