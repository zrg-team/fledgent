import type { AgentTerminal } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { moodOf, nameOf } from '../terminals/model'

/** What the icon beside the clock is told. `engines/tray` takes it as it is. */
export type TrayNews = {
  words: { open: string; quit: string; waiting: string; working: [string, string] }
  now: { waiting: { id: string; name: string }[]; working: number; running: number }
  /** A new version that waits for the user. */
  update?: string
}

/** The icon counts by itself when the window is closed, so it gets the texts with their gaps. */
export function newsOf(list: AgentTerminal[], update: string | undefined, t: Translator): TrayNews {
  // What Fledgent asks a client itself needs no answer from the user.
  const running = list.filter((x) => !x.ended && !x.run)
  const [one, two] = [1, 2].map((count) => t('tray.working', { count }))
  return {
    words: {
      open: t('tray.open'),
      quit: t('tray.quit'),
      waiting: t('terminals.noticeWaiting', { title: '{title}' }),
      working: [one, two.replace('2', '{count}')],
    },
    now: {
      waiting: running
        .filter((x) => moodOf(x) === 'waiting')
        .map((x) => ({ id: x.id, name: nameOf(x) })),
      working: running.filter((x) => moodOf(x) === 'working').length,
      running: running.length,
    },
    update,
  }
}
