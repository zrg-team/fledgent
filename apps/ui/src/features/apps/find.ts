import { apps, fold, type App } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { allNames } from '../../lib/clients'

const more = ['about', 'get1', 'get2', 'get3', 'try1', 'try2', 'try3'] as const
const wordsOf = (text: string) => fold(text).match(/[\p{L}\p{N}.-]+/gu) ?? []
/** "videos" finds "video", and "anim" finds "animation". */
const alike = (word: string, asked: string) =>
  word.startsWith(asked) || (word.length > 3 && asked.startsWith(word) && asked.length - word.length < 3)

/**
 * Apps for a request in everyday words. Those that have every word come first. When there is none,
 * such as for "a video for my TikTok", the words that few apps have decide which ones come close.
 */
export function findApps(query: string, t: Translator): { apps: App[]; close?: true } {
  const asked = wordsOf(query)
  if (!asked.length) return { apps }
  const texts = apps.map((app) => {
    const part = (name: (typeof more)[number] | 'name' | 'line' | 'find') =>
      t(`appText.${app.id}_${name}`, { clients: allNames.join(', ') })
    const kind = `${t(`apps.group_${app.group}`)} ${app.id.replaceAll('-', ' ')}`
    // The first ones are other names for the same thing.
    const known = part('find').split(', ')
    const parts = [
      [part('name'), app.id, ...known.slice(0, 3)],
      [part('line'), kind, ...known.slice(3)],
      more.map(part),
    ]
    return { app, parts: parts.map((x) => wordsOf(x.join(' '))) }
  })
  /** 3 in the name, 2 in its line, a little in the long texts, 0 when the app does not have it. */
  const place = (parts: string[][], word: string) => {
    const at = parts.findIndex((words) => words.some((w) => alike(w, word)))
    return at < 0 ? 0 : [3, 2, 0.3][at]
  }
  const rated = texts.map(({ app, parts }) => ({ app, places: asked.map((w) => place(parts, w)) }))
  const weights = asked.map((_, i) => {
    const count = rated.filter((x) => x.places[i]).length
    return count ? Math.log(apps.length / count) : 0
  })
  const all = rated
    .map(({ app, places }) => ({
      app,
      whole: places.every(Boolean),
      score: places.reduce((sum, p, i) => sum + p * weights[i], 0),
    }))
    .sort((a, b) => b.score - a.score)
  const whole = all.filter((x) => x.whole)
  if (whole.length) return { apps: whole.map((x) => x.app) }
  const near = all.filter((x) => x.score > 0 && x.score >= all[0].score * 0.6).slice(0, 6)
  return { apps: near.map((x) => x.app), close: true }
}
