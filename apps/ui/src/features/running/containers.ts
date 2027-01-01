import type { LiveContainer, LiveContainers, LiveLoad } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { runs } from './runs'

const day = 86400000

export const canStart = (c: LiveContainer) =>
  c.state === 'exited' || c.state === 'created' || c.state === 'paused'
/** Compose names the service, which is what people call it. */
export const nameOf = (c: LiveContainer) => c.service ?? c.name

export type Mood = 'on' | 'off' | 'look'
/** What ended with an error long ago needs nobody any more. */
export function moodOf(c: LiveContainer, now: number): Mood {
  if (c.state === 'dead' || c.state === 'restarting' || c.health === 'unhealthy') return 'look'
  if (c.failed) return now - c.since < day ? 'look' : 'off'
  return c.state === 'running' ? 'on' : 'off'
}
export function stateOf(c: LiveContainer, t: Translator) {
  if (c.failed) return t('containers.failed', { code: String(c.code) })
  if (c.health === 'unhealthy' || c.health === 'starting') return t(`containers.health_${c.health}`)
  return t(`containers.state_${c.state}`)
}

/** What needs a look comes first, then what runs. */
export function inOrder({ containers, at }: LiveContainers) {
  const place = { look: 0, on: 1, off: 2 }
  const of = (c: LiveContainer) => place[moodOf(c, at)] + (runs(c) ? 0 : 0.5)
  return [...containers].sort((a, b) => of(a) - of(b))
}
/** Those of one Compose project belong together. The others stand alone at the end. */
export function stacksOf(list: LiveContainer[]) {
  const all = new Map<string | null, LiveContainer[]>()
  for (const c of list) {
    const stack = all.get(c.stack)
    if (stack) stack.push(c)
    else all.set(c.stack, [c])
  }
  return [...all]
}

/** What they take together. It is no part of the programs, which their own small system hides. */
export function loadOfAll(seen?: LiveContainers): LiveLoad {
  const all = { cpu: 0, memory: 0, threads: 0, count: 0 }
  for (const { load } of seen?.containers ?? []) {
    if (!load) continue
    all.cpu += load.cpu
    all.memory += load.memory
    all.threads += load.threads
    all.count++
  }
  return all
}
