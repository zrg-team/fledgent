import { useSyncExternalStore } from 'react'
import { save, saved } from '../../lib/saved'
import { updates } from '../../services/api'
import { goesOn, type AppNews } from './model'

const place = 'fledgent-update-auto'
/** How often a download is asked how far it is. */
const every = 300

/** Nothing in the browser. There the app comes from its source code. */
let news: AppNews | undefined,
  automatic = saved(place) === 'yes',
  /** When somebody has asked GitHub for the last time, and got an answer. */
  lookedAt: number | undefined
const watchers = new Set<() => void>()
function tell(next: AppNews | undefined) {
  news = next
  for (const w of watchers) w()
}
const watch = (w: () => void) => {
  watchers.add(w)
  return () => void watchers.delete(w)
}

/** Does one step, and shows meanwhile how far it is. */
async function step(work: () => Promise<AppNews>) {
  let over = false
  const answer = work().finally(() => (over = true))
  async function follow() {
    while (!over) {
      const now = await updates.state()
      if (over) return
      tell(now)
      await new Promise((resolve) => setTimeout(resolve, every))
    }
  }
  // The answer has everything, so a question that fails meanwhile does no harm.
  void follow().catch(() => {})
  tell(await answer)
}

export const updating = {
  async look() {
    await step(updates.look)
    if (news && !news.failed) lookedAt = Date.now()
    if (automatic) await updating.load()
  },
  async load() {
    if (news?.stage === 'found') await step(updates.load)
  },
  /** The window closes here and opens again. */
  place: () => step(updates.place),
  automatic: () => automatic,
  setAutomatic(on: boolean) {
    automatic = on
    save(place, on ? 'yes' : 'no')
    tell(news)
    if (on) void updating.load()
  },
  lookedAt: () => lookedAt,
}

let opened = false
/** Looks once each time the app is opened. The page can start again in the same window. */
export async function lookOnOpen() {
  if (opened || !updates.able) return
  opened = true
  tell(await updates.state())
  // The page has started again while something was going on.
  while (news && goesOn(news)) {
    await new Promise((resolve) => setTimeout(resolve, every))
    tell(await updates.state())
  }
  if (news?.able && news.stage !== 'ready') await updating.look()
}

/** Draws again when something about it changes. */
export const useUpdate = () => useSyncExternalStore(watch, () => news)
/** The choice, for the page with the settings. */
export const useAutomatic = () => useSyncExternalStore(watch, updating.automatic)
