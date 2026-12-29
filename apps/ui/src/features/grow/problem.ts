import type { View } from '@fledgent/contracts'
import { codeOf, translateText, type Translator } from '@fledgent/i18n'

/** Why the last skill test of the agent stopped, in the language of the user. */
export function testProblem({ sleepError: problem, trial }: View, t: Translator) {
  if (!problem) return undefined
  if (typeof problem === 'string' || problem.code !== 'testFailed') return translateText(problem, t)
  // Without its draft there is nothing left to try again.
  if (!trial) return undefined
  const detail = reason(problem.params?.detail, t)
  return translateText(detail ? { ...problem, params: { ...problem.params, detail } } : problem, t)
}
/** The test runs in a program of its own, which saves its reason as text in one language. */
function reason(text: unknown, t: Translator) {
  const code = codeOf(text)
  return code && t.maybe('errors.' + code)
}
