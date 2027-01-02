import type { ChatActivity } from '@fledgent/contracts'

export const chatId = (x: Pick<ChatActivity, 'agent' | 'question'>) => `chat/${x.agent}/${x.question}`

export function chatTarget(id: string) {
  const [kind, agent, question, extra] = id.split('/')
  if (kind === 'chat' && agent && question && extra === undefined) return { agent, question }
  return undefined
}

export const chatText = {
  waiting: 'questions.noticeWaiting',
  done: 'questions.noticeDone',
  failed: 'questions.noticeFailed',
} as const

/** The same for a chat that stands beside a work. */
export const aboutWork = {
  waiting: 'work.noticeWaiting',
  done: 'work.noticeDone',
  failed: 'work.noticeFailed',
} as const

/** A quick reply can arrive between two polls. A new turn in the same thread still counts. */
export function chatEvent(before: ChatActivity | undefined, now: ChatActivity, first: boolean) {
  if (now.mood === before?.mood && (!now.turn || now.turn === before.turn)) return
  if (now.mood === 'waiting') return 'waiting'
  if (first) return
  if (now.mood === 'failed') return 'failed'
  if (now.mood === 'idle' && (now.turn || before?.mood === 'working' || before?.mood === 'waiting'))
    return 'done'
  return 'seen'
}
