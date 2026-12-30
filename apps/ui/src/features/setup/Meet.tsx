import type { Client, Memory, Mismatch } from '@fledgent/contracts'
import { ArrowRight, Brain, List as ListIcon, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { beat, calm } from './calm'
import { burst, fly, node, run } from './effects'
import { kindIcon } from './icons'
import type { Only, Tab } from './List'
import {
  aloneIn,
  answerOf,
  areas,
  canGuess,
  compared,
  isGuess,
  knownBy,
  learned,
  problems,
  sameIn,
  sideOf,
  skips,
  sumOf,
  type Kind,
  type Plan,
  type Problem,
} from './model'
import { RuleChoice } from './RuleChoice'
import { askOf, fixText, lesson, outcome, settledBy, short, titleOf, useAbout, valueOf } from './words'
import type { Say, Show } from './World'

type Area = (typeof areas)[number]
/** What the clients talk about, so that each kind of thing and of problem is heard once. */
const talks: [Area, Problem][] = [
  ['instructions', 'differs'],
  ['skills', 'missing'],
  ['servers', 'missing'],
  ['skills', 'differs'],
  ['instructions', 'missing'],
  ['servers', 'differs'],
  ['instructions', 'unread'],
  ['skills', 'unread'],
]
/** So many of the answers are seen on their way. The others go with them. */
const seen = 6
/** So long the numbers run when the answer is there. */
const runs = 420

/**
 * The second step of a folder with a history: all clients are compared at once, and then they show what
 * they see differently. One click puts all of it in order, however much it is, and asks nothing.
 */
export function Meet({
  plan,
  lone,
  clients,
  rest,
  change,
  setShow,
  look,
  next,
}: {
  plan: Plan
  /** The memories that not all of them have. */
  lone?: Memory[]
  clients: readonly Client[]
  /** Nobody has touched anything for a while, so nobody watches. */
  rest: boolean
  change: (part: Partial<Plan>) => void
  setShow: (show: Show) => void
  /** Shows the list, with one kind of thing, or with one kind of problem. */
  look: (tab: Tab, only?: Only) => void
  next: () => void
}) {
  const { t, fmt } = useI18n()
  const about = useAbout()
  const { from, checked, fixed } = plan,
    { list, looking } = from,
    all = compared(from)
  const [part, move] = useState(checked ? 1 : 0),
    [turn, rotate] = useState(0),
    [held, hold] = useState<Kind>(),
    [fixing, fix] = useState(false),
    /** The number runs down to what is left. */
    [left, count] = useState<number>()
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => void (alive.current = false)
  }, [])
  const alone = aloneIn(from),
    single = clients.length < 2 ? clients[0] : undefined,
    { guessed, kept } = sumOf(plan)

  useEffect(() => {
    if (checked || looking) return
    const began = performance.now(),
      takes = calm() ? 1 : runs
    let frame = requestAnimationFrame(function step(now) {
      const next = Math.min(1, Math.max(0, now - began) / takes)
      move(next)
      if (next < 1) return void (frame = requestAnimationFrame(step))
      change({ checked: true })
      burst(node('core'), list.length ? 'ask' : 'good', 26)
    })
    for (const { label, clients: readers } of from.files)
      for (const [i, c] of readers.entries())
        void fly(node('core'), node(c), label, { takes: 520, delay: i * 70 })
    return () => cancelAnimationFrame(frame)
  }, [looking])

  const talk = useMemo(
    () =>
      talks.flatMap(([area, problem]) => {
        const of = list.filter((x) => x.area === area && x.state === problem)
        const first = of.find((x) => !canGuess(x)) ?? of[0],
          // People also see how something ends that nothing shows.
          open = of.find((x) => canGuess(x) && x !== first)
        return [first, area === 'instructions' ? open : undefined].filter((x) => !!x)
      }),
    [list],
  )
  const heard = held ? talk.filter((x) => x.area === held) : talk,
    x = heard[turn % (heard.length || 1)]
  useEffect(() => {
    if (!checked || fixed || fixing || rest || calm() || heard.length < 2) return
    const timer = setInterval(() => rotate((n) => n + 1), 3600)
    return () => clearInterval(timer)
  }, [checked, fixed, fixing, rest, heard.length])

  /** What a client says about it: its answer, or that it does not have it. */
  function sayOf(x: Mismatch, c: Client): Say {
    if (skips(x, c)) return { text: t('setup.iSkip'), tone: 'ask' }
    const side = sideOf(x, c)
    if (!side) return { text: t(`setup.iLack_${x.area}`), tone: 'ask' }
    const mine = about.source(side)
    if (x.sides.length < 2) return { text: t(`setup.iHave_${x.area}`), from: mine, tone: 'good' }
    return {
      ...{ text: short(valueOf(t, x, side)), from: mine, tone: 'ask' },
      newer: plan.rule === 'newer' && isGuess(plan, x) && side === x.sides[Number(answerOf(plan, x))],
    }
  }
  useEffect(() => {
    if (!checked) return setShow({ bit: 'searching', links: {} })
    const base: Show = {
      counts: Object.fromEntries(clients.map((c) => [c, knownBy(plan, c)])),
      part: sameIn(plan),
    }
    const linked = (link: 'good' | 'ask') => Object.fromEntries(clients.map((c) => [c, link]))
    if (fixing)
      return setShow({
        ...{ ...base, part: sameIn({ ...plan, fixed: true }) },
        ...{ bit: 'multitasking', links: linked('good') },
      })
    if (fixed)
      return setShow({
        ...{ ...base, bit: 'party', links: linked('good'), glow: true },
        says: Object.fromEntries(
          clients.map((c): [Client, Say] => {
            const news = learned(plan, c),
              lines = news.slice(0, 2).map((x) => lesson(t, x, Number(answerOf(plan, x))))
            return [
              c,
              lines.length
                ? { text: '', tone: 'good', lines, more: news.length - 2 }
                : { text: t('setup.nothingNew'), tone: 'none' },
            ]
          }),
        ),
      })
    if (alone) {
      const own = [
        ...list.filter((x) => sideOf(x, alone)).map((x) => short(titleOf(x))),
        ...(lone ?? []).map((m) => m.title),
      ]
      return setShow({
        ...{ ...base, bit: 'waiting' },
        links: Object.fromEntries(clients.map((c) => [c, c === alone ? 'good' : 'off'])),
        says: Object.fromEntries(
          clients.map((c): [Client, Say | undefined] => [
            c,
            c !== alone
              ? { text: t('setup.neverHere'), tone: 'none' }
              : own.length
                ? { text: '', lines: own.slice(0, 2), more: own.length - 2 }
                : undefined,
          ]),
        ),
      })
    }
    if (!x) return setShow({ ...base, bit: 'party', links: linked('good') })
    setShow({
      ...{ ...base, bit: 'done', ask: askOf(t, x) },
      says: Object.fromEntries(clients.map((c) => [c, sayOf(x, c)])),
      links: Object.fromEntries(
        clients.map((c) => [
          c,
          skips(x, c) || !sideOf(x, c) ? 'off' : x.state === 'missing' ? 'good' : 'ask',
        ]),
      ),
      hint: { title: short(outcome(t, x, answerOf(plan, x)), 60), text: short(about.why(plan, x), 150) },
    })
  }, [checked, fixed, fixing, x?.id, plan, lone, clients.length, t])

  async function order() {
    fix(true)
    const began = performance.now(),
      takes = 900
    if (list.length && !calm())
      requestAnimationFrame(function step(now) {
        const part = Math.min(1, Math.max(0, now - began) / takes)
        if (!alive.current) return
        count(kept + Math.round((list.length - kept) * (1 - part)))
        if (part < 1) requestAnimationFrame(step)
      })
    const told = list.flatMap((x) => {
      const answer = answerOf(plan, x)
      return answer === 'leave'
        ? []
        : [{ words: lesson(t, x, answer), who: x.sides[answer]!.clients[0]! }]
    })
    const own = (lone ?? []).map((m) => ({ words: m.title, who: m.clients[0]! }))
    await Promise.all(
      [...told, ...(alone ? own : [])]
        .slice(0, seen)
        .map(({ words, who }, i) =>
          fly(node(who), node('core'), short(words, 60), { takes: 480, delay: i * 75 }),
        ),
    )
    for (const c of clients)
      void run(node('core'), node(c), 'good', 9).then(() => burst(node(c), 'good', 8))
    await beat(320)
    if (!alive.current) return
    change({ fixed: true })
    fix(false)
    burst(node('core'), 'good', 50)
    // There is nothing to look at that the user has not seen already.
    if (alone || !list.length) next()
  }

  const memories = lone?.length ?? from.memories
  const tiles = [
    ...areas.map((area) => {
      const of = list.filter((x) => x.area === area)
      return {
        ...{ id: area as Kind, name: t(`setup.part_${area}`), count: of.length, Icon: kindIcon[area] },
        about: problems
          .map((p) => ({ p, count: of.filter((x) => x.state === p).length }))
          .filter((x) => x.count)
          .map(({ p, count }) => t(`setup.some_${p}`, { count })),
      }
    }),
    {
      ...{ id: 'memory' as Kind, name: t('setup.part_memory'), count: memories, Icon: Brain },
      about: [t('setup.toShare')],
    },
  ]
  const head = !checked
    ? t('setup.checking')
    : fixed
      ? t('setup.settled', { count: list.length - kept })
      : single
        ? t('setup.oneHere', { client: names[single] })
        : alone
          ? t('setup.oneTitle', { client: names[alone] })
          : list.length
            ? t('setup.mismatches', { count: left ?? list.length })
            : t('setup.noMismatches')
  const sub = !checked
    ? all && !looking
      ? t('setup.comparing', { count: Math.round(all * part) })
      : t('setup.reading')
    : fixed
      ? settledBy(t, plan)
      : single
        ? t('setup.oneHereSub')
        : alone
          ? t('setup.oneSub')
          : all
            ? t(list.length ? 'setup.meetSub' : 'setup.agreeSub', {
                count: all,
                time: fmt.number(tenths(from.took)),
              })
            : t('setup.nothingYet')
  const some = list.length > 0 || memories > 0
  return (
    <>
      <header className="obHead">
        <h1 aria-live="polite">{head}</h1>
        <p>{sub}</p>
        {checked && !fixed && !alone && !single && some && (
          <div className="obTiles" data-busy={fixing || undefined}>
            {tiles.map(({ id, name, count, Icon, about }) => (
              <button
                key={id}
                aria-current={(!fixing && x?.area === id) || undefined}
                disabled={!count || fixing}
                data-tip={count ? t('setup.seeThem') : undefined}
                onPointerEnter={() => id !== 'memory' && (hold(id), rotate(0))}
                onPointerLeave={() => hold(undefined)}
                onClick={() => look(id)}
              >
                <Icon />
                <span>
                  <b>
                    {name} {count > 0 && <em>{fmt.number(count)}</em>}
                  </b>
                  <small className="cut">
                    {count ? about.map((x) => <span key={x}>{x}</span>) : t('setup.allSame')}
                  </small>
                </span>
              </button>
            ))}
          </div>
        )}
      </header>
      <footer className="obFoot" data-quiet={!checked || undefined}>
        <div className="obActs">
          {fixed || single ? (
            <button autoFocus className="btn primary obLarge obNext" onClick={next}>
              {t('setup.next')}
              <ArrowRight />
            </button>
          ) : (
            <button
              className="btn primary obLarge obNext"
              disabled={!checked || fixing}
              onClick={() => (some ? void order() : next())}
            >
              {alone ? t('setup.tellOthers') : fixText(t, plan)}
              <ArrowRight />
            </button>
          )}
          {some && !single && (
            <button
              className="btn ghost obLarge"
              disabled={!checked || fixing}
              onClick={() =>
                fixed && guessed ? look('all', 'guess') : look(list.length ? 'all' : 'memory')
              }
            >
              <ListIcon />
              {fixed && guessed ? t('setup.guesses', { count: guessed }) : t('setup.seeThem')}
            </button>
          )}
        </div>
        <div className="obQuiet">
          {checked && !fixed && !alone && <RuleChoice plan={plan} change={change} />}
          <p>
            <Undo2 />
            {t(fixed || !list.length ? 'setup.keeps' : 'setup.noChoice')}
          </p>
        </div>
      </footer>
    </>
  )
}
/** A look takes less than a second. */
const tenths = (seconds: number) => Math.max(0.1, Math.round(seconds * 10) / 10)
