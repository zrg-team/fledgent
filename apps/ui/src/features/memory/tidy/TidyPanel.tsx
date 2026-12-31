import type { Client, MemoryHome, TidyChange } from '@fledgent/contracts'
import { languages, toText, translateText, type Text } from '@fledgent/i18n'
import { CheckCheck, CheckCircle2, LoaderCircle, Sparkles } from 'lucide-react'
import { useRef, useState } from 'react'
import type { AppCtx, MemoryRequest } from '../../../app/context'
import { DetailsTitle } from '../../../components/details/DetailsTitle'
import { More } from '../../../components/More'
import { Notice } from '../../../components/Notice'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import type { Opened } from '../model'
import { doneIn, effortOf, isAuto, sortOut } from './model'
import { TidyAuto } from './TidyAuto'
import { TidyCard } from './TidyCard'
import { TidyDone } from './TidyDone'
import { TidyMissed } from './TidyMissed'
import { TidyRunning } from './TidyRunning'
import { TidyStart } from './TidyStart'
import { TidyWho } from './TidyWho'
import { TidyWordless } from './TidyWordless'
import { useTidy } from './useTidy'

/** A suggestion takes this long to go, see tidy.css. */
const leaves = 260
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * What can be better in one place or in all of them. A client finds it, and the user decides, or only
 * what nobody else can decide where it works by itself. Everything that was made can be taken back.
 */
export function TidyPanel({
  ctx,
  home,
  place,
  at,
  here,
  nameOf,
  open,
  openPlace,
}: {
  ctx: AppCtx
  home?: MemoryHome
  /** Without one it is about all of them. */
  place?: string
  /** The suggestion that the user comes back to. */
  at?: string
  /** The clients on this computer. */
  here: readonly Client[]
  nameOf: (place: string) => string
  open: (what?: Opened) => void
  openPlace?: (id: string) => void
}) {
  const { t, fmt, locale } = useI18n()
  const [asked, setAsked] = useState(false)
  const { value, problem: unread } = useTidy(place, asked)
  const [chosen, choose] = useState<Client | ''>(),
    [leaving, setLeaving] = useState<string[]>([]),
    [left, setLeft] = useState<{ rev?: string; ids: string[] }>({ ids: [] }),
    [busy, setBusy] = useState(false),
    [problem, setProblem] = useState<Text>('')
  const title = useRef<HTMLElement>(null)
  const language = languages[locale].name
  const all = place === undefined

  const { run, auto } = value ?? {}
  // Until the next answer, what was just decided is still in this one.
  const decided = left.rev === value?.rev ? left.ids : []
  const places = (value?.places ?? []).map((p) => {
    const changes = p.changes.filter((c) => !decided.includes(c.id))
    return { ...p, changes, ...sortOut(changes, isAuto(value!, p.id)) }
  })
  const found = places.filter((p) => p.waits.length),
    kept = places.filter((p) => p.stays.length),
    soon = places.reduce((n, p) => n + p.soon.length, 0),
    stays = kept.reduce((n, p) => n + p.stays.length, 0),
    done = doneIn(places),
    looks = !!run || asked,
    effort = effortOf(places, all)
  const client = (chosen ?? value?.client) || undefined
  const failed = ctx.terminals.list.findLast(
    ({ agent, run }) =>
      run?.op === 'memoryLook' && (all || agent === place) && run.asked.some((q) => q.failed),
  )
  const own = home && [home.all, ...home.places].map((p) => p.id)

  /** The button that was pressed is no longer there, and the keyboard goes on from the top. */
  const toTop = () => title.current?.focus({ preventScroll: true })
  /** Sends a decision. What it is about goes away meanwhile. */
  async function act(r: MemoryRequest, ids: string[] = []) {
    setBusy(true)
    setProblem('')
    setLeaving(ids)
    const gone = new Promise((done) => setTimeout(done, ids.length && !calm() ? leaves : 0))
    try {
      await ctx.remember(r)
      await gone
      setLeft({ rev: value?.rev, ids: [...decided, ...ids] })
      if (ids.length) toTop()
    } catch (e) {
      setProblem(toText(e))
    }
    setLeaving([])
    setBusy(false)
  }
  /** `missed` asks only about what the last look has left out, `words` only for search words. */
  async function start(only?: { missed?: true; words?: true }) {
    setAsked(true)
    toTop()
    setProblem(await ctx.compare({ op: 'memoryLook', place, client, language, ...only }))
    setAsked(false)
  }
  /** From now on it works without the user, or only with them: here, or in all places. */
  const change = (on: boolean, who?: Client) =>
    void act({ op: 'memoryAuto', place, on, client: who ?? null, language })
  const openMemory = (id: string, from = '') => open({ kind: 'memory', id, from })
  const who = (
    <TidyWho
      here={here}
      chosen={client}
      choose={(next) => {
        choose(next ?? '')
        if (auto) change(true, next)
      }}
    />
  )
  /** The one that is asked about everything. Without one, each client is asked about its own. */
  const reader = client ?? (effort.clients.length === 1 ? effort.clients[0] : undefined),
    sends = reader ? t('tidy.sends', { client: names[reader] }) : t('tidy.sendsOwn')
  const begin = value && (
    <TidyStart
      effort={effort}
      all={all}
      found={found.length > 0}
      auto={!!auto}
      who={auto ? null : who}
      sends={sends}
      start={() => void start()}
    />
  )
  // Before anybody has compared them, that comes first, unless something already waits for the user.
  const first = !looks && !auto && !effort.at && !!effort.own && !found.length
  const list = (p: (typeof places)[number], changes: TidyChange[], title = '') => (
    <Suggestions
      key={p.id}
      changes={changes}
      title={title}
      name={all ? nameOf(p.id) : undefined}
      show={all && openPlace ? () => openPlace(p.id) : undefined}
      at={at}
      leaving={leaving}
      busy={busy}
      open={openMemory}
      apply={(change, right) =>
        void act(
          { op: 'memoryApply', place: p.id, change, right },
          change ? [change] : changes.filter((c) => c.safe).map((c) => c.id),
        )
      }
      leave={(change) => void act({ op: 'memoryLeave', place: p.id, change }, [change])}
    />
  )
  const improved = (
    <TidyDone
      list={done}
      nameOf={all ? nameOf : undefined}
      busy={busy}
      undo={(token) => void act({ op: 'memoryRestore', token }).then(toTop)}
      open={openMemory}
    />
  )
  return (
    <>
      <DetailsTitle
        ref={title}
        mark={
          <span className="tile">
            <Sparkles />
          </span>
        }
        kind={all ? t('memory.whole') : nameOf(place)}
      >
        {t('tidy.title')}
      </DetailsTitle>
      {/* Who comes to review something should see it at once. */}
      {!found.length && <p>{t(auto ? 'tidy.aboutAuto' : 'tidy.about')}</p>}
      {(problem || unread) && <Notice kind="warn">{translateText(problem || unread!, t)}</Notice>}
      {looks && (
        <TidyRunning
          run={run}
          name={run?.place && run.place !== place && own?.includes(run.place) ? nameOf(run.place) : ''}
          open={run?.id ? () => ctx.openTerminal(run.id!) : undefined}
          stop={() => ctx.remember({ op: 'memoryStop' }).then(toTop)}
        />
      )}
      {!looks && effort.missed > 0 && (
        <TidyMissed
          count={effort.missed}
          auto={!!auto}
          // With something new, the choice is already below.
          who={!auto && !effort.fresh && who}
          open={failed && (() => ctx.openTerminal(failed.id))}
          retry={() => void start({ missed: true })}
        />
      )}
      {/* With something new, the look below also finds words for them. */}
      {!looks && (auto || !effort.fresh) && effort.words.notes > 0 && (
        <TidyWordless
          effort={effort.words}
          auto={!!auto}
          who={!effort.missed && who}
          sends={sends}
          start={() => void start({ words: true })}
        />
      )}
      {first && begin}
      {found.map((p) => {
        const count = { count: p.waits.length }
        return list(p, p.waits, t(isAuto(value!, p.id) ? 'tidy.asks' : 'tidy.suggestions', count))
      })}
      {value && (
        <>
          {soon > 0 ? (
            <div className="tidyNote">
              <LoaderCircle className="turning" />
              <span>
                <b>{t('tidy.soon', { count: soon })}</b>
                <small>{t('tidy.soonAbout')}</small>
              </span>
            </div>
          ) : (
            auto &&
            !found.length &&
            !looks &&
            effort.at > 0 && (
              <div className="tidyNote" data-good>
                <CheckCircle2 />
                <span>
                  <b>{t('tidy.asksNone')}</b>
                  <small>{t('tidy.last', { time: fmt.time(effort.at) })}</small>
                </span>
              </div>
            )
          )}
          {/* Where it works by itself, what came of it is what people want to see. */}
          {auto && improved}
          {!looks && !auto && !first && begin}
          <TidyAuto
            of={value}
            nameOf={all ? nameOf : undefined}
            who={who}
            busy={busy}
            flip={() => change(!auto, client)}
          />
          {stays > 0 && (
            <More
              title={t('tidy.kept', { count: stays })}
              open={kept.some((p) => p.stays.some((c) => c.id === at))}
            >
              <p className="tidyQuiet">{t('tidy.keptAbout')}</p>
              {kept.map((p) => list(p, p.stays))}
            </More>
          )}
          {!looks && auto && <More title={t('grow.advanced')}>{begin}</More>}
          {!auto && improved}
        </>
      )}
    </>
  )
}

/** What can be better in one place. */
function Suggestions({
  changes,
  title,
  name,
  show,
  at,
  leaving,
  busy,
  apply,
  leave,
  open,
}: {
  changes: TidyChange[]
  /** How many wait for the user. Empty where they do not wait. */
  title: string
  /** Only on the page for all places. */
  name?: string
  show?: () => void
  at?: string
  leaving: string[]
  busy: boolean
  /** Makes one change, or all that are safe. Of those that disagree, `right` is right. */
  apply: (change?: string, right?: number) => void
  leave: (change: string) => void
  open: (id: string, from: string) => void
}) {
  const { t } = useI18n()
  const safe = title ? changes.filter((c) => c.safe).length : 0
  return (
    <section className="tidyPlace">
      {(name || title) && (
        <div className="tidyBar">
          <h3>
            {name ? (
              <>
                {show ? (
                  <button className="link" onClick={show}>
                    {name}
                  </button>
                ) : (
                  name
                )}
                {title && <small>{title}</small>}
              </>
            ) : (
              title
            )}
          </h3>
          {safe > 1 && (
            <button className="btn small soft" disabled={busy} onClick={() => apply()}>
              <CheckCheck />
              {t('tidy.applySafe', { count: safe })}
            </button>
          )}
        </div>
      )}
      <ul>
        {changes.map((c) => (
          <TidyCard
            key={c.id}
            change={c}
            leaving={leaving.includes(c.id)}
            busy={busy}
            shown={c.id === at}
            apply={(right) => apply(c.id, right)}
            leave={() => leave(c.id)}
            open={(id) => open(id, c.id)}
          />
        ))}
      </ul>
    </section>
  )
}
