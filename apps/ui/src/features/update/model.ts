import type { Translator } from '@fledgent/i18n'

/** What the window knows about new versions of the app. See `update.rs` in `apps/desktop`. */
export type AppNews = {
  /** Whether this copy can replace itself. One that somebody has built can not. */
  able: boolean
  current: string
  stage: 'idle' | 'looking' | 'found' | 'loading' | 'ready' | 'placing'
  version: string | null
  notes: string | null
  /** How many bytes are here, and how many it will be. */
  done: number
  total: number | null
  failed: { at: 'looking' | 'loading' | 'placing'; why: string } | null
}

/** Something happens by itself, and nobody can do anything now. */
export const goesOn = ({ stage }: AppNews) =>
  stage === 'looking' || stage === 'loading' || stage === 'placing'
/** A new version waits for the user. */
export const waits = ({ stage }: AppNews) => stage === 'found' || stage === 'ready'
/** The menu tells about it. That nobody has found anything is only on the page with the settings. */
export const shows = (news: AppNews) =>
  !!news.version && news.stage !== 'idle' && news.stage !== 'looking'

/** The share that is here, or undefined while nobody knows how much it will be. */
export const share = ({ stage, done, total }: AppNews) =>
  stage === 'loading' && total ? Math.min(1, done / total) : undefined

export function titleOf({ stage, version }: AppNews, t: Translator) {
  const about = { version: version ?? '' }
  if (stage === 'loading') return t('update.loading', about)
  if (stage === 'placing') return t('update.placing', about)
  return t(stage === 'ready' ? 'update.ready' : 'update.found', about)
}
/** What did not work. */
export const problemOf = ({ failed }: AppNews, t: Translator) =>
  failed &&
  t(
    failed.at === 'looking'
      ? 'update.failedLooking'
      : failed.at === 'loading'
        ? 'update.failedLoading'
        : 'update.failedPlacing',
  )

/** Where everything about a version is, with pictures. */
export const pageOf = (version: string) =>
  `https://github.com/zrg-team/fledgent/releases/tag/v${encodeURIComponent(version)}`

const picture =
  /^\p{Extended_Pictographic}[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{FE0F}\u{200D}]*/u
/** The lines of the notes. One in a list has the icon of its change, or a dot. */
export const noteLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const words = line.replace(/^[-*#]+ /, '').replace(/\*\*|`/g, ''),
        icon = words.match(picture)?.[0]
      return {
        icon: icon ?? (/^[-*] /.test(line) ? '•' : undefined),
        words: icon ? words.slice(icon.length).trim() : words,
      }
    })
