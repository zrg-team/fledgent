import {
  mainAgent,
  type Client,
  type TeamAnswer,
  type TeamQuestion,
  type View,
  type WorkItem,
  type WorkPlace,
  type WorkVersion,
} from '@fledgent/contracts'
import type { Format, Translator } from '@fledgent/i18n'
import type { Ctx } from '../../app/context'
import { isHere, usualClient } from '../../lib/here'
import { pending } from '../team/questionModel'

/** What a view of one version gets. Each type of project has its own, see `app/modes.ts`. */
export type WorkView = {
  ctx: Ctx
  version: WorkVersion
  /** The place that a message is about. */
  place?: WorkPlace
  /** Absent where the version is only there to be compared. */
  select?: (place?: WorkPlace) => void
  /** The file is no longer the one that is on the screen. */
  changed: () => void
}
/** Who hears the next message about a work. Without a member it is the main agent of the project. */
export type Route = { member?: string; client?: Client }

export const newest = (item: WorkItem) => item.versions.at(-1)!
export const versionOf = (item: WorkItem, file?: string) => item.versions.find((v) => v.file === file)
export const folderOf = (key: string) => key.split('/').slice(0, -1).join('/')
/** Two works can have the same name in different folders, or with different endings. */
export function titleOf(item: WorkItem, all: readonly WorkItem[]) {
  const twins = all.filter((x) => x !== item && x.name === item.name)
  if (!twins.length) return item.name
  return twins.some((x) => folderOf(x.key) === folderOf(item.key))
    ? item.key.split('/').at(-1)!
    : item.key
}

export const rootOf = (round: TeamQuestion) => round.parent ?? round.id
/** All messages about a work, whoever got them, in the order in which they were sent. */
export const roundsOf = (history: readonly TeamQuestion[], item: string) =>
  history.filter((round) => round.work?.item === item).sort((a, b) => a.at - b.at)

/** The client that would answer: the one chosen for this work, or what the member or the project prefers. */
export function clientOf(a: View, members: readonly { id: string; client?: Client }[], route: Route) {
  if (route.client && isHere(a, route.client)) return route.client
  return members.find((m) => m.id === route.member)?.client ?? usualClient(a)
}
/**
 * The chat that the next message goes on with. It is the same only for the same work, agent and client, so
 * that no session hears of something that belongs to another one.
 */
export function threadOf(rounds: readonly TeamQuestion[], member = mainAgent, client?: Client) {
  const last = rounds.findLast((round) => {
    const [answer] = round.answers
    return answer?.member === member && answer.client === client && answer.state !== 'skipped'
  })
  return last && { root: rootOf(last), answer: last.answers[0]! }
}
/** What Send does with the session of that chat. */
export type Going = 'starts' | 'resumes' | 'continues'

/** The message that a version came from. */
export function makerOf(rounds: readonly TeamQuestion[], file: string) {
  for (const round of rounds.toReversed())
    for (const answer of round.answers)
      if (answer.made?.some((made) => made.file === file)) return { round, answer }
  return undefined
}
export type Doing = { round: TeamQuestion; answer: TeamAnswer }
/** What happens with a work just now, or how the last message about it has ended without a result. */
export function doingOf(rounds: readonly TeamQuestion[]): Doing | undefined {
  const at = (ok: (answer: TeamAnswer) => boolean) => {
    const round = rounds.findLast((x) => x.answers.some(ok))
    return round && { round, answer: round.answers.find(ok)! }
  }
  const busy = at(pending)
  if (busy) return busy
  const last = rounds.at(-1)
  const ended = last?.answers.find((x) => x.state === 'stopped' || x.state === 'failed')
  return last && ended && { round: last, answer: ended }
}

/** Minutes and seconds, as a player shows them. */
export function clock(seconds: number) {
  const tenths = Math.round(seconds * 10)
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0')
  const text = `${two((tenths % 36000) / 600)}:${two((tenths % 600) / 10)}.${tenths % 10}`
  return tenths < 36000 ? text : Math.floor(tenths / 36000) + ':' + text
}
/** A place in a few words, for the line below a message. */
export function placeText(place: WorkPlace, t: Translator, fmt: Format) {
  if (place.kind === 'point')
    return t('work.point', { x: fmt.percent(place.x), y: fmt.percent(place.y) })
  if (place.kind === 'time') {
    const time = clock(place.from) + (place.to === undefined ? '' : ' – ' + clock(place.to))
    return place.name ? place.name + ' · ' + time : time
  }
  const text = place.text.replace(/\s+/g, ' ').trim()
  return '“' + (text.length > 60 ? text.slice(0, 57).trimEnd() + '…' : text) + '”'
}
/** So many letters of a text can go with a message. */
export const longest = 4000
