import type { Skill } from '../grown/growing'
import type { WayState } from '../grown/ways'
import type { Folds } from './folds'

/** So many are in view until somebody wants to see all. */
const atFirst = 6
/**
 * First what waits for the user or moves, then what the project has, with a result before the ones
 * without, and last what did not help.
 */
const order: Record<WayState, number> = {
  ...{ asks: 0, failed: 0, ready: 0, old: 0 },
  ...{ testing: 1, line: 2, added: 3, same: 4 },
}
/** What somebody has just published keeps its row, so that they see what came of their click. */
const turnOf = (x: Skill, { opened }: Folds) => (x.has && x.at > opened ? 1 : order[x.state])
/**
 * The skills that have a row now, and the others. They stay in the order of their sources, so that no
 * wire crosses another one and a row does not jump when its skill comes further.
 */
export function rowsOf(skills: Skill[], folds: Folds) {
  // The line with "1 more" takes as much room as the row itself.
  if (folds.isOpen('skills') || skills.length <= atFirst + 1) return { shown: skills, hidden: [] }
  const first = [...skills]
    .sort(
      (x, y) =>
        turnOf(x, folds) - turnOf(y, folds) || Number(y.proven) - Number(x.proven) || y.at - x.at,
    )
    .slice(0, atFirst)
  const has = (x: Skill) => first.includes(x) || folds.isOpen('in-skill-' + x.key)
  return { shown: skills.filter(has), hidden: skills.filter((x) => !has(x)) }
}
/** The end of a wire. It is dashed where nothing has come of it yet. */
export const to = (target: string, has: unknown) => target + (has ? '' : '~')
/** Where the wires of these skills end: at the row of each, or at the line for those without one. */
export function endsOf(list: Skill[], skills: Skill[], folds: Folds) {
  if (!skills.length) return ['skills~']
  const { hidden } = rowsOf(skills, folds),
    behind = list.filter((x) => hidden.includes(x))
  return [
    ...list.filter((x) => !behind.includes(x)).map((x) => to('skill-' + x.key, x.has)),
    ...(behind.length
      ? [
          to(
            'skills',
            behind.some((x) => x.has),
          ),
        ]
      : []),
  ]
}
