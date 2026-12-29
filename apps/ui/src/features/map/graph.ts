import type { Skill, View } from '@fledgent/contracts'

/** The middle of a node on the map of a skill. */
export type Point = [number, number]

/** The size of that map. */
export const skillSize = { width: 1240, height: 650 }

export const docRoot: Point = [147, 327],
  docRank: Point = [362, 327],
  docCenter: Point = [842, 327],
  sleepCenter: Point = [798, 314]

export function pointList(n: number, x: number, center: number, gap: number): Point[] {
  return Array.from({ length: n }, (_, i) => [x, center + (i - (n - 1) / 2) * gap])
}

export function refPoints(s: Skill) {
  return pointList(s.source_trajectories.length, 590, 327, 139)
}

export function commandList(a: View) {
  return [...a.policy.checks, ...a.policy.automatic]
}

export function keyOf(s: Skill) {
  return s.name + '@' + (s.proof?.appliedRev ?? 'current')
}

/** The name of a node on the map of a skill. Its lines and sessions can have any name themselves. */
export function partOf(s: Skill, key: string) {
  const line = s.source_trajectories.indexOf(key),
    check = (s.validation ?? []).indexOf(key)
  if (s.origin === 'resource' && line >= 0) return 'line-' + line
  if (check >= 0) return 'check-' + check
  // The skill is what the whole map is about, so nothing has to stand out.
  return key === 'skill' ? '' : key
}

export type Pane = 'map' | 'skill' | 'proof' | 'source' | 'document' | 'command' | 'guide'

export type Selection = { pane: Pane; key: string }

/** The name of the node whose details are open. */
export function portOf({ pane, key }: Selection) {
  if (pane === 'source') return key
  if (pane === 'document') return 'file-' + key
  if (pane === 'command') return 'commands'
  if (pane === 'guide') return 'guide-' + key
  return pane === 'proof' ? 'learn' : ''
}

export const cut = (s: string, n = 23) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

export const percent = (v: number | undefined) => (v == null ? '—' : Math.round(100 * v) + '%')
