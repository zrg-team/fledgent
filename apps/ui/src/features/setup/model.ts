import {
  ownTestLimit,
  type AgentIcon,
  type Client,
  type FilePlace,
  type FolderLook,
  type Mismatch,
  type SyncRule,
} from '@fledgent/contracts'
import { lacking } from '../sync/model'

/** What is compared. Memories are something else: nobody contradicts them, so they are only shared. */
export const areas = ['instructions', 'skills', 'servers'] as const
export type Kind = (typeof areas)[number] | 'memory'
/** They say different things, not all have it, or it is there and a client does not read it. */
export const problems = ['differs', 'missing', 'unread'] as const
export type Problem = (typeof problems)[number]
export type Side = Mismatch['sides'][number]

/** A folder, and what a quick look at it has shown. */
export type Found = {
  root: string
  /** The answer is still on its way. */
  looking?: boolean
  /** No client has worked here yet, and no file here is meant for one. */
  fresh?: boolean
  /** Those on this computer, and those of them that know something about this folder. */
  clients: Client[]
  known: Client[]
  /** What differs, and how many instructions, skills and servers all of them have. */
  list: Mismatch[]
  same: number
  /** How many memories there are, how many each client has, and where to read them. */
  memories: number
  kept: Partial<Record<Client, number>>
  place?: string
  /** So many seconds the look has taken. */
  took: number
  /** The files with instructions in the folder, and who reads them. */
  files: { label: string; clients: Client[] }[]
}

/** The number of the side that counts for all of them, or it stays as it is. */
export type Answer = number | 'leave'
export type Autos = {
  /** One memory for all clients, and what differs later is settled by the rule. */
  sync: boolean
  sessions: boolean
  memories: boolean
  /** Servers and skills come when they are needed. */
  onDemand: boolean
  freehand: boolean
  /** Its sessions can write to each other. */
  messages: boolean
}
const known = ['folder', 'look', 'alone', 'ready'] as const
const fresh = ['folder', 'basics', 'alone', 'ready'] as const
export type Step = (typeof known)[number] | (typeof fresh)[number]

export type Plan = {
  from: Found
  name: string
  icon?: AgentIcon
  /** Sessions start with it. Missing means the one that has worked here most. */
  client?: Client
  /** The folder is made first, in `from.root`. */
  git?: boolean
  /** Where its files go. Missing means the place that fits the folder best. */
  place?: FilePlace
  /** Its tasks are files in the same place. */
  tasks: boolean
  /** The user has said yes to a rule that counts for more than this project. */
  agreed: boolean
  /** The files that somebody else has shared with the folder count. */
  use: boolean
  step: Step
  /** The furthest step so far. */
  reached: number
  /** The clients have been compared. */
  checked?: boolean
  /** All of it is settled, and all of it is saved. */
  fixed?: boolean
  done?: boolean
  /** What the user has changed by hand. Nobody has to: the rest comes from the proof, or from the rule. */
  answers: Record<string, Answer>
  rule: SyncRule
  autos: Autos
  /** For a new project: what it is about, and how the user likes to work. */
  about: string
  added: string[]
}

export const nothing = (root: string): Found => ({
  ...{ root, clients: [], known: [], list: [], same: 0, memories: 0, kept: {}, took: 0, files: [] },
})
/** What the page needs of a look. Two files that say the same are no difference. */
export function foundOf(look: FolderLook, took: number): Found {
  const { sync, guides, memories, found } = look
  const files = guides.filter((f) => f.scope === 'project'),
    here = (c: Client) => sync.clients.includes(c),
    list = sync.gaps.filter((g) => g.state !== 'copies' && g.status === 'open')
  const known = [...new Set([...found.clients, ...files.flatMap((f) => f.clients)])].filter(here)
  return {
    ...{ root: look.root, clients: sync.clients, known, list, same: sync.same, files, took },
    ...{ memories: sum(memories), kept: memories, place: look.place },
    fresh: !known.length && !list.some((g) => g.scope === 'project'),
  }
}
const sum = (of: Found['kept']) => Object.values(of).reduce((n, x) => n + x, 0)

export const start = (from: Found, name: string, git?: boolean): Plan => ({
  ...{ from, name, git, answers: {}, rule: 'newer', about: '', added: [] },
  ...{ tasks: false, agreed: false, use: true },
  ...{ step: from.fresh ? 'basics' : 'look', reached: 1 },
  // A new project has nothing to put in order yet, so nothing of the plan is used there.
  // Bash runs outside the sandbox of a client, so it waits until somebody wants it.
  autos: {
    ...{ sync: true, sessions: false, memories: !from.fresh, onDemand: true, freehand: false },
    messages: false,
  },
})

export const sideOf = (x: Mismatch, c: Client) => x.sides.find((s) => s.clients.includes(c))
export const skips = (x: Mismatch, c: Client) => x.state === 'unread' && lacking(x).includes(c)
/** Whether the user can say which side counts. Without a way to do it, it has to stay. */
export const canPick = (x: Mismatch) => !!x.how
/** Nothing shows which side is right, so the rule decides it. The user can change the rule. */
export const canGuess = (x: Mismatch) => x.choice
/** What is right without the user: the side with the proof, or the one of the rule. */
function own(x: Mismatch, rule: SyncRule): Answer {
  if (x.safe) return x.likely?.side ?? 0
  return (x.choice ? x.by?.[rule] : undefined) ?? 'leave'
}
export const answerOf = ({ answers, rule }: Plan, x: Mismatch): Answer => answers[x.id] ?? own(x, rule)
/** The rule has settled it, and not the user. */
export const isGuess = (plan: Plan, x: Mismatch) => x.choice && plan.answers[x.id] === undefined
/** How many are settled in which way. */
export function sumOf(plan: Plan) {
  const { list } = plan.from,
    free = list.filter((x) => plan.answers[x.id] === undefined)
  return {
    proven: free.filter((x) => x.safe).length,
    guessed: free.filter((x) => x.choice).length,
    kept: list.filter((x) => answerOf(plan, x) === 'leave').length,
  }
}
/** This changes something for the client, once the answer counts for all of them. */
export const learns = (x: Mismatch, answer: Answer, c: Client) =>
  answer !== 'leave' && sideOf(x, c) !== x.sides[answer]
/** What a client learns from everything that is settled. */
export const learned = (plan: Plan, c: Client) =>
  plan.from.list.filter((x) => learns(x, answerOf(plan, x), c))

export const stepsOf = ({ from }: Plan): readonly Step[] => (from.fresh ? fresh : known)

/** Only one client knows this folder, so nobody could contradict it. */
export const aloneIn = ({ known, clients }: Found) =>
  known.length === 1 && clients.length > 1 ? known[0] : undefined
export const compared = ({ same, list }: Found) => same + list.length
/** How much of the instructions, skills and servers is the same for every client, from 0 to 100. */
export function sameIn(plan: Plan) {
  const all = compared(plan.from),
    open = plan.fixed ? sumOf(plan).kept : plan.from.list.length
  return all ? Math.floor((1 - open / all) * 100) : 100
}
/** How many things a client knows, before or after the others have told it theirs. */
export function knownBy(plan: Plan, c: Client) {
  const { from, fixed, autos } = plan
  const knows = (x: Mismatch) => {
    const answer = answerOf(plan, x)
    return fixed && answer !== 'leave' ? true : !!sideOf(x, c) && !learns(x, answer, c)
  }
  const memories = plan.done && autos.sync ? from.memories : (from.kept[c] ?? 0)
  return from.same + from.list.filter(knows).length + memories
}

/**
 * The most questions for comparing all memories once: about 525 tokens for each memory, 40,000 in one
 * question, six of these at most, and one that checks the answers. See docs/MEMORY-OPTIMIZATION.md.
 */
export const looksFor = (memories: number) => Math.min(6, Math.ceil((memories * 525) / 40000) || 1) + 1
/** The most questions a day that the switches allow. */
export const asksADay = ({ sessions, memories }: Autos, from: Found) =>
  (sessions ? ownTestLimit : 0) + (memories ? looksFor(from.memories) : 0)
