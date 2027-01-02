import { z } from 'zod'
import { Client } from './clients'
import type { StoredSession } from './storage'
import type { Hit } from './terminal'

/** A session cannot be allowed fewer, and with more nobody would notice the limit. */
export const mostMessages = 1000
export const MessageLimit = z.number().int().min(1).max(mostMessages)

const id = z.string().regex(/^m-[0-9a-f]{10}$/)
/** What the page asks about the messages between sessions, and what the user decides there. */
export const MessageAsk = z.discriminatedUnion('op', [
  /** The newest ones of all projects, or of one. Answers without them when `seen` is still the mark. */
  z
    .object({
      op: z.literal('messageList'),
      agent: z.string().min(1).max(100).optional(),
      seen: z.number().int().nonnegative().optional(),
      /** Only older ones than this. */
      before: z.number().int().nonnegative().optional(),
    })
    .strict(),
  /** The whole text of one that was cut. */
  z.object({ op: z.literal('messageText'), id }).strict(),
  /** Where it is in the conversation of the session that sent it (`from`) or got it (`to`). */
  z.object({ op: z.literal('messagePlace'), id, side: z.enum(['from', 'to']) }).strict(),
  /** Its sender may send as many again as the limit says. */
  z.object({ op: z.literal('messageAllow'), id }).strict(),
  /** Takes one away that has not gone in. */
  z.object({ op: z.literal('messageDrop'), id }).strict(),
  /**
   * Sends one again that has not arrived. A session that has ended goes on for it in a new terminal,
   * and the answer names that one.
   */
  z.object({ op: z.literal('messageAgain'), id, restart: z.string().min(1).max(128).optional() }).strict(),
])
export type MessageAsk = z.infer<typeof MessageAsk>

/** A session that sends or gets a message, as it was then. */
export type MessageEnd = {
  /** The terminal that it ran in. */
  terminal: string
  client: Client
  /** The ID that its client gave it. */
  key?: string
  title?: string
  /** The name of the team member that works there. */
  member?: string
}
export type MessageWhy =
  | 'works'
  | 'question'
  | 'draft'
  | 'starts'
  | 'limit'
  | 'ended'
  | 'off'
  | 'unsure'
  | 'old'
export type SessionMessage = {
  id: string
  agent: string
  at: number
  /** When its state was last another one. */
  changed: number
  from: MessageEnd
  to: MessageEnd
  text: string
  /** Only the start of the text. */
  cut?: boolean
  /** `sending`: handed over, and not seen in the other session yet. `failed`: it does not go by itself. */
  state: 'waiting' | 'sending' | 'delivered' | 'failed'
  why?: MessageWhy
}
/** Newest first. Without `messages` nothing has changed. */
export type MessageLook = { mark: number; messages?: SessionMessage[]; more?: boolean }
/** No session: it is no longer on the disk. No hit: the conversation does not have the message. */
export type MessagePlace = { session?: StoredSession; hit?: Hit }
export type MessageReply = MessageLook | MessagePlace | string | { terminal: string } | null
