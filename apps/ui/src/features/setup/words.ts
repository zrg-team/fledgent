import type { Client, Mismatch } from '@fledgent/contracts'
import { translateText, type Translator } from '@fledgent/i18n'
import { useMemo } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { lastPart } from '../../lib/paths'
import { answerOf, isGuess, sumOf, type Answer, type Plan, type Side } from './model'

const day = 86400000

/** An entry of a file as people read it, without the marks of Markdown. */
export const plain = (text: string) =>
  text
    .replace(/^\s*[-*+]\s+/, '')
    .replace(/\*\*|`/g, '')
    .trim()
/** Enough of it for a small place. */
export const short = (text: string, most = 90) =>
  text.length > most ? text.slice(0, most - 1).trimEnd() + '…' : text
/** What it is about, on one line. */
export const titleOf = (x: Mismatch) =>
  x.area === 'instructions' && x.whole === undefined ? plain(x.title) : x.title

type Apart = { before: string; after: string; parts: string[] }
const known = new WeakMap<Mismatch, Apart>()
/** What is not the same in some texts, and the words with which all of them begin and end. */
export function apart(texts: readonly string[]): Apart {
  const all = texts.map((text) => plain(text).split(/\s+/)),
    [first = []] = all,
    most = Math.min(...all.map((words) => words.length))
  const same = (at: (words: string[]) => string | undefined) => all.every((w) => at(w) === at(first))
  let head = 0,
    tail = 0
  while (head < most && same((w) => w[head])) head++
  while (tail < most - head && same((w) => w.at(-1 - tail))) tail++
  // One of them only has less. A word that is the same is better there than nothing.
  if (all.some((w) => w.length === head + tail)) {
    if (tail) tail--
    else if (head) head--
  }
  const between = (words: string[]) => words.slice(head, words.length - tail).join(' ')
  return {
    before: first.slice(0, head).join(' '),
    after: tail ? first.slice(-tail).join(' ') : '',
    parts: all.map((words) => between(words).replace(/[.,;:]+$/, '')),
  }
}
function apartOf(x: Mismatch) {
  const old = known.get(x)
  if (old) return old
  const next = apart(x.sides.map((s) => s.text ?? ''))
  known.set(x, next)
  return next
}

const asIn = (t: Translator, side: Side) => t('setup.asIn', { client: names[side.clients[0]!] })
/** What a client has, in a word or two. With one side there is only having it or not. */
export function valueOf(t: Translator, x: Mismatch, side: Side) {
  if (x.sides.length < 2) return t('setup.has')
  if (x.area === 'instructions') return apartOf(x).parts[x.sides.indexOf(side)] || asIn(t, side)
  if (side.version) return side.version
  // Its age only says something when the others are older or newer.
  const ages = new Set(x.sides.map((s) => s.at && agoOf(t, s.at)))
  return side.at && ages.size === x.sides.length ? agoOf(t, side.at) : asIn(t, side)
}
/** What counts after an answer, in a word or two. */
export function outcome(t: Translator, x: Mismatch, answer: Answer) {
  if (answer === 'leave') return t('setup.staysApart')
  const side = x.sides[answer]!
  if (x.sides.length < 2) return t('setup.allGet')
  return x.area === 'instructions' ? valueOf(t, x, side) : (side.version ?? asIn(t, side))
}
/** What somebody has learned, as it stands in a list. */
export function lesson(t: Translator, x: Mismatch, answer: number) {
  const text = x.sides[answer]!.text
  if (x.area === 'instructions')
    return text ? short(plain(text)) : t('setup.lesson_whole', { name: x.title })
  return t(`setup.lesson_${x.area}`, { name: x.title })
}

/** So much of a sentence has to be the same before it can be asked without the rest. */
const enough = 8
/** The question behind a mismatch, as somebody would ask it. */
export function askOf(t: Translator, x: Mismatch) {
  const name = short(titleOf(x))
  if (x.whole !== undefined) return t('setup.askWho_whole', { name })
  if (x.sides.length < 2) return t(`setup.askWho_${x.area}`, { name })
  if (x.area !== 'instructions') return t(`setup.askWhat_${x.area}`, { name })
  // “The dev server runs on port 3000.” and “… 5173.” ask for the port by themselves.
  const { before, after } = apartOf(x)
  if ((before + after).length >= enough && before)
    return short([before, '…', after.replace(/[.!?:]+$/, '')].filter(Boolean).join(' ')) + '?'
  const above = x.sides.find((s) => s.above)?.above
  return above
    ? t('setup.askAbout_instructions', { name: short(plain(above).replace(/[.:]+$/, '')) })
    : t('setup.askWhat_instructions')
}

/** What the one click does. It never promises something for those that have to stay as they are. */
export function fixText(t: Translator, plan: Plan) {
  const all = plan.from.list.length,
    count = all - sumOf(plan).kept
  if (!count) return t('setup.next')
  return t(count === all ? 'setup.fix' : 'setup.fixSome', { count })
}
/** How everything was settled, in a sentence for each way. */
export function settledBy(t: Translator, plan: Plan) {
  const { proven, guessed, kept } = sumOf(plan),
    { rule } = plan
  if (!guessed && !kept) return t('setup.settledSub')
  return [
    proven && t('setup.sumProven', { count: proven }),
    guessed &&
      (rule === 'newer' || rule === 'most'
        ? t(`setup.sum_${rule}`, { count: guessed })
        : t('setup.sum_client', { count: guessed, client: names[rule] })),
    kept && t('setup.sumKept', { count: kept }),
  ]
    .filter(Boolean)
    .join(' ')
}

export function agoOf(t: Translator, at: number) {
  const days = Math.max(0, Math.floor((Date.now() - at) / day))
  if (days < 1) return t('setup.today')
  return days < 45
    ? t('setup.daysAgo', { count: days })
    : t('setup.monthsAgo', { count: Math.round(days / 30) })
}
/** Where a client has it. The settings of a user have no file that everybody would know. */
export const placeOf = (t: Translator, { places: [first], clients }: Side) =>
  first ? first.file : t('setup.settingsOf', { client: names[clients[0]!] })

/** The words about where something is from, and why it counts. */
export function useAbout() {
  const { t } = useI18n()
  return useMemo(() => {
    const ago = (at: number) => agoOf(t, at)
    /** What shows that it is right, or why it stays. */
    function proof(x: Mismatch) {
      if (x.why) return translateText(x.why, t)
      if (x.safe && x.likely)
        return t(x.likely.why === 'project' ? 'setup.proof_project' : 'setup.proof_changed')
      if (x.state === 'missing') return t('setup.onlyIn', { name: placeOf(t, x.sides[0]!) })
      const [part] = x.parts ?? []
      if (part && !x.choice) return t(`sync.part_${part.what}`, { names: part.names.join(', ') })
      return t(x.state === 'unread' ? 'setup.unreadAbout' : 'setup.noProof')
    }
    return {
      ago,
      proof,
      source: (s: Side) =>
        [
          placeOf(t, s),
          s.places[0]?.line && t('setup.line', { line: s.places[0].line }),
          s.at && ago(s.at),
        ]
          .filter(Boolean)
          .join(' · '),
      /** Below the name in the list: why this counts. */
      why(plan: Plan, x: Mismatch) {
        if (plan.answers[x.id] !== undefined) return t('setup.chosen')
        if (!isGuess(plan, x)) return proof(x)
        const answer = answerOf(plan, x),
          at = answer === 'leave' ? undefined : x.sides[answer]!.at,
          { rule } = plan
        if (rule === 'most') return t('setup.guess_most')
        if (rule !== 'newer') return t('setup.guess_client', { client: names[rule] })
        return at ? t('setup.guess_newer', { ago: ago(at) }) : t('setup.guess_first')
      },
    }
  }, [t])
}
/** The names of these clients, for one sentence. */
export const listOf = (fmt: { list: (names: string[]) => string }, clients: readonly Client[]) =>
  fmt.list(clients.map((c) => names[c]))
/** A folder with the same name as another one is shown with the folder that it is in. */
export function folderNames(paths: readonly string[]) {
  const last = paths.map(lastPart)
  return paths.map((path, i) =>
    last.filter((x) => x === last[i]).length > 1
      ? path.split(/[\\/]/).filter(Boolean).slice(-2).join('/')
      : last[i]!,
  )
}
