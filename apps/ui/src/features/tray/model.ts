import type { AgentTerminal, ChatActivity } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { chatId } from '../terminals/chatNews'
import { type Mood, moodOf, nameOf } from '../terminals/model'

/** What the icon beside the clock is told. `engines/tray` takes it as it is. */
export type TrayNews = {
  words: {
    open: string
    quit: string
    chat: string
    waiting: string
    working: [string, string]
    /** What a notification says below the name of the session. */
    news: { waiting: string; done: string; failed: string }
  }
  now: { sessions: { id: string; name: string; project?: string; mood: Mood; turn?: string }[] }
  /** A new version that waits for the user. */
  update?: string
  /** Whether the user looks at the window, and so needs no notification. */
  seen: boolean
  notify: boolean
  login?: boolean
  iconOnly?: boolean
  /** Something else that has finished. */
  told?: { title: string; body: string }
}

/** Without a title, the name is all that the user has written. */
const longest = 120

/** The icon counts by itself when the window is closed, so it gets the texts with their gaps. */
export function newsOf(
  list: AgentTerminal[],
  agents: { id: string; name: string }[],
  t: Translator,
  chats: ChatActivity[] = [],
) {
  const [one, two] = [1, 2].map((count) => t('tray.working', { count }))
  const names = new Map(agents.map((a) => [a.id, a.name]))
  return {
    words: {
      open: t('tray.open'),
      quit: t('tray.quit'),
      chat: t('questions.group'),
      waiting: t('terminals.noticeWaiting', { title: '{title}' }),
      working: [one, two.replace('2', '{count}')],
      news: { waiting: t('tray.waiting'), done: t('tray.done'), failed: t('tray.failed') },
    },
    now: {
      sessions: [
        ...list
          .map((x) => ({ x, mood: moodOf(x) }))
          // What Fledgent asks a client itself needs no answer from the user.
          .filter(({ x, mood }) => !x.run && !x.chat && (!x.ended || mood === 'failed'))
          .map(({ x, mood }) => ({
            id: x.id,
            name: nameOf(x).slice(0, longest),
            project: names.get(x.agent),
            mood,
          })),
        ...chats
          .filter((x) => x.mood !== 'stopped')
          .map((x) => ({
            id: chatId(x),
            turn: x.turn,
            name: t('questions.group'),
            project: names.get(x.agent),
            mood: x.mood,
          })),
      ],
    },
  } satisfies Partial<TrayNews>
}
