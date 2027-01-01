import type { LiveBuild, LiveBuilds } from '@fledgent/contracts'
import type { Mood } from './containers'

const day = 86400000

/** It is not over yet. One that waits for a person counts too. */
export const isOn = ({ state }: LiveBuild) =>
  state === 'running' || state === 'queued' || state === 'waiting'
/** Somebody else works on it, so it says nothing about the work here. */
export const isOfOthers = (b: LiveBuild) => b.why.kind === 'repo'

/** What failed long ago needs nobody any more. */
export function moodOf(b: LiveBuild, now: number): Mood {
  if (b.state === 'waiting') return 'look'
  if (b.state === 'failed') return now - (b.ended ?? b.since) < day ? 'look' : 'off'
  return isOn(b) ? 'on' : 'off'
}
/** The own ones that a person wants to see at once: what needs a look, and then what runs. */
export function frontOf(seen: LiveBuilds) {
  const at = seen.at ?? 0
  const own = seen.runs.filter((b) => !isOfOthers(b))
  return [...own.filter((b) => moodOf(b, at) === 'look'), ...own.filter((b) => moodOf(b, at) === 'on')]
}
/** The own ones that a person has to look at. */
export const toLookAt = (seen: LiveBuilds) =>
  frontOf(seen).filter((b) => moodOf(b, seen.at ?? 0) === 'look')
/**
 * Whether the map has a place for them. Without a run there is one only when a file says that there are
 * some, and nobody knows them.
 */
export const hasBuilds = (seen?: LiveBuilds) =>
  !!seen && (seen.runs.length > 0 || (!!seen.file && (!seen.on || !!seen.problem)))
/** Why nobody knows them. That is not the same as none. */
export const noteOf = ({ on, runs }: LiveBuilds) => (!on ? 'off' : runs.length ? undefined : 'unknown')
/** Git shows so much of the name of a commit. */
export const shortOf = (commit: string) => commit.slice(0, 7)
