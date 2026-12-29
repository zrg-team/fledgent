import type { Client, MemoryHome, TidyPlace } from '@fledgent/contracts'
import { languages, toText, translateText, type Text } from '@fledgent/i18n'
import { CheckCheck, Sparkles } from 'lucide-react'
import { useRef, useState } from 'react'
import type { AppCtx, MemoryRequest } from '../../../app/context'
import { DetailsTitle } from '../../../components/details/DetailsTitle'
import { More } from '../../../components/More'
import { Notice } from '../../../components/Notice'
import { useI18n } from '../../../i18n/I18nProvider'
import type { Opened } from '../model'
import { effortOf } from './model'
import { TidyAuto } from './TidyAuto'
import { TidyCard } from './TidyCard'
import { TidyDone } from './TidyDone'
import { TidyRunning } from './TidyRunning'
import { TidyStart } from './TidyStart'
import { TidyWho } from './TidyWho'
import { useTidy } from './useTidy'

/** A suggestion takes this long to go, see tidy.css. */
const leaves = 260
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * What can be better in one place or in all of them. A client finds it, the user decides, and
 * everything that was done can be taken back.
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
  const { t, locale } = useI18n()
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
  const places = (value?.places ?? []).map((p) => ({
    ...p,
    changes: p.changes.filter((c) => !decided.includes(c.id)),
  }))
  const found = places.filter((p) => p.changes.length),
    looks = !!run || asked,
    effort = effortOf(places, all)
  const client = (chosen ?? value?.client) || undefined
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
  async function start() {
    setAsked(true)
    toTop()
    setProblem(await ctx.compare({ op: 'memoryLook', place, client, language }))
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
  const begin = value && (
    <TidyStart
      effort={effort}
      all={all}
      found={found.length > 0}
      client={client}
      who={auto ? null : who}
      start={() => void start()}
    />
  )
  // Before anybody has compared them, that comes first, unless something already waits for the user.
  const first = !looks && !auto && !effort.at && !!effort.own && !found.length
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
      {!found.length && <p>{t('tidy.about')}</p>}
      {(problem || unread) && <Notice kind="warn">{translateText(problem || unread!, t)}</Notice>}
      {looks && (
        <TidyRunning
          run={run}
          name={run?.place && run.place !== place && own?.includes(run.place) ? nameOf(run.place) : ''}
          open={run?.id ? () => ctx.openTerminal(run.id!) : undefined}
          stop={() => ctx.remember({ op: 'memoryStop' }).then(toTop)}
        />
      )}
      {first && begin}
      {found.map((p) => (
        <Suggestions
          key={p.id}
          of={p}
          name={all ? nameOf(p.id) : undefined}
          show={all && openPlace ? () => openPlace(p.id) : undefined}
          at={at}
          leaving={leaving}
          busy={busy}
          open={openMemory}
          apply={(change) =>
            void act(
              { op: 'memoryApply', place: p.id, change },
              change ? [change] : p.changes.filter((c) => c.safe).map((c) => c.id),
            )
          }
          leave={(change) => void act({ op: 'memoryLeave', place: p.id, change }, [change])}
        />
      ))}
      {value && (
        <>
          {!looks && !auto && !first && begin}
          <TidyAuto
            of={value}
            nameOf={all ? nameOf : undefined}
            who={who}
            busy={busy}
            flip={() => change(!auto, client)}
          />
          {!looks && auto && <More title={t('grow.advanced')}>{begin}</More>}
          <TidyDone
            places={places}
            nameOf={all ? nameOf : undefined}
            busy={busy}
            undo={(token) => void act({ op: 'memoryRestore', token }).then(toTop)}
            open={openMemory}
          />
        </>
      )}
    </>
  )
}

/** Everything that can be better in one place. */
function Suggestions({
  of: p,
  name,
  show,
  at,
  leaving,
  busy,
  apply,
  leave,
  open,
}: {
  of: TidyPlace
  /** Only on the page for all places. */
  name?: string
  show?: () => void
  at?: string
  leaving: string[]
  busy: boolean
  /** Makes one change, or all that are safe. */
  apply: (change?: string) => void
  leave: (change: string) => void
  open: (id: string, from: string) => void
}) {
  const { t } = useI18n()
  const safe = p.changes.filter((c) => c.safe).length,
    count = t('tidy.suggestions', { count: p.changes.length })
  return (
    <section className="tidyPlace">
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
              <small>{count}</small>
            </>
          ) : (
            count
          )}
        </h3>
        {safe > 1 && (
          <button className="btn small soft" disabled={busy} onClick={() => apply()}>
            <CheckCheck />
            {t('tidy.applySafe', { count: safe })}
          </button>
        )}
      </div>
      <ul>
        {p.changes.map((c) => (
          <TidyCard
            key={c.id}
            change={c}
            leaving={leaving.includes(c.id)}
            busy={busy}
            shown={c.id === at}
            apply={() => apply(c.id)}
            leave={() => leave(c.id)}
            open={(id) => open(id, c.id)}
          />
        ))}
      </ul>
    </section>
  )
}
