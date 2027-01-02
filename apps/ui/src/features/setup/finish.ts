import type { Client, Mismatch, Request } from '@fledgent/contracts'
import { answerOf, type Plan } from './model'

type Choices = Omit<Extract<Request, { op: 'setUp' }>, 'op' | 'id' | 'version'>
/** So long the own instructions of a project can be. */
const room = 6000
/** So many are changed with one request. */
const atOnce = 500

/** What a new project is about and how the user likes to work, as every client reads it. */
export const saidIn = ({ about, added }: Plan) =>
  [about.trim(), added.map((x) => '- ' + x).join('\n')].filter(Boolean).join('\n\n').slice(0, room)

/** Everything that the user has chosen, for one request. */
export function choicesOf(plan: Plan, clients: readonly Client[], language: string): Choices {
  const { from, answers, autos, rule } = plan
  const own = from.list.filter((x) => answers[x.id] !== undefined),
    left = own.filter((x) => answers[x.id] === 'leave').map((x) => x.id),
    text = saidIn(plan)
  const picks = own.flatMap((x) => {
    const answer = answers[x.id]
    return typeof answer === 'number' ? [{ gap: x.id, side: x.sides[answer]!.key }] : []
  })
  return {
    ...{ clients: [...clients], picks, left, alike: autos.sync },
    ...{ onDemand: autos.onDemand, freehand: autos.freehand, messages: autos.messages },
    // In a new project nobody has seen what differs in the settings of the user.
    ...((plan.fixed || autos.sync) && { rest: rule }),
    ...(autos.memories && { tidy: { language } }),
    ...(autos.sessions && { sessions: true }),
    ...(text && { instructions: text }),
  }
}

const parts = <X>(list: X[]) =>
  Array.from({ length: Math.ceil(list.length / atOnce) }, (_, i) =>
    list.slice(i * atOnce, (i + 1) * atOnce),
  )
type Change =
  | { op: 'syncUndo'; gaps: string[] }
  | { op: 'syncSolve'; picks: { gap: string; side: string }[] }
/** What the user has changed after all of it was settled. The old answer is taken back first. */
export function changesOf(before: Plan, now: Plan): Change[] {
  const other = now.from.list.filter((x) => answerOf(before, x) !== answerOf(now, x))
  const back = other.filter((x) => answerOf(before, x) !== 'leave').map((x) => x.id),
    picks = other.flatMap((x: Mismatch) => {
      const answer = answerOf(now, x)
      return answer === 'leave' ? [] : [{ gap: x.id, side: x.sides[answer]!.key }]
    })
  return [
    ...parts(back).map((gaps) => ({ op: 'syncUndo' as const, gaps })),
    ...parts(picks).map((picks) => ({ op: 'syncSolve' as const, picks })),
  ]
}
