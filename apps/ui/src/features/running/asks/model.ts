import type { LiveAnswer, LiveAsks } from '@fledgent/contracts'
import type { Session } from '../model'

/** What the user has chosen and written so far for one question. */
export type Draft = { picks: number[]; own: boolean; text: string }
export type Asker = Session & { asks: LiveAsks }

/** It stays when the map moves, when the conversation opens and on the way to another page. */
const drafts = new Map<string, Draft[]>()
export const draftOf = ({ id, questions }: LiveAsks): Draft[] =>
  drafts.get(id) ?? questions.map((q) => ({ picks: [], own: !q.options.length, text: '' }))
export function keepDraft(id: string, draft: Draft[]) {
  drafts.delete(id)
  drafts.set(id, draft)
  // A question that was answered somewhere else never asks for its draft again.
  if (drafts.size > 40) drafts.delete(drafts.keys().next().value!)
}
export const dropDraft = (id: string) => drafts.delete(id)

const isDone = ({ picks, own, text }: Draft) => !!picks.length || (own && !!text.trim())
export const doneOf = (draft: Draft[]) => draft.filter(isDone).length
/** A message can leave a question open, but a client wants an answer to each of its own. */
export const canSend = (asks: LiveAsks, draft: Draft[]) =>
  doneOf(draft) >= (asks.message ? 1 : draft.length) &&
  draft.every(({ own, text }, i) => !own || !!text.trim() || !asks.questions[i].options.length)
export const answersOf = (draft: Draft[]): LiveAnswer[] =>
  draft.map(({ picks, own, text }) => ({
    picks: [...picks].sort((a, b) => a - b),
    ...(own && text.trim() && { text: text.trim() }),
  }))

/** Only a terminal of the app takes an answer, and only when it is known what can be chosen. */
export const canAnswer = (s: Pick<Session, 'terminal' | 'asks'>) =>
  !!s.terminal && !!s.asks?.questions.length
/** Who asks, and for what. */
export const askName = ({ kind }: LiveAsks) => `running.asks_${kind}` as const
/** What it asks in one line. */
export const lineOf = ({ kind, text, title, questions }: LiveAsks) =>
  (kind === 'approval' && text) || questions[0]?.text || title || text || ''

/** Those that ask, the ones that can go on with an answer from here first, the oldest before the others. */
export function askersOf(sessions: Session[]): Asker[] {
  const rank = (s: Asker) => (canAnswer(s) ? 0 : 2) + (s.asks.message ? 1 : 0)
  return sessions
    .filter((s): s is Asker => !!s.asks && !s.ended)
    .sort((a, b) => rank(a) - rank(b) || a.since - b.since)
}
