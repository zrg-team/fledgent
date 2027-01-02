import type { Client, Guides } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { Globe, List, LoaderCircle, SearchX, TriangleAlert, Waypoints } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import type { AppCtx, Ctx } from '../../app/context'
import { Bit } from '../../components/Bit'
import { Choices } from '../../components/Choices'
import { Beside, useBelow } from '../../components/details/Beside'
import { Notice } from '../../components/Notice'
import { Fact, PageBar } from '../../components/PageBar'
import { Splitter } from '../../components/Splitter'
import { useI18n } from '../../i18n/I18nProvider'
import { keepsOwn } from '../team/MemoryMode'
import { ChosenMembers, MemberKnows } from './ChosenMember'
import { ChosenPlace } from './ChosenPlace'
import { begin, Composer, type PlaceItem, type Saved } from './Composer'
import { Gone } from './Gone'
import { Keepers } from './Keepers'
import { MemberSelect } from './MemberSelect'
import { MemoryFilters } from './MemoryFilters'
import { hubOf, PlaceMark, useBoard, usePicture, type By, type Group } from './MemoryGraph'
import { MemoryList, type Part } from './MemoryList'
import { MemoryPanel } from './MemoryPanel'
import type { Shown } from './MemoryRow'
import { MemorySwitches, ShareEverywhere } from './MemorySwitches'
import { MemoryStage } from './MemoryStage'
import {
  countBy,
  keepersOf,
  everyone,
  everything,
  everywhere,
  fits,
  isLost,
  isNew,
  lostTip,
  ownerOf,
  placeName,
  together,
  writerOf,
  you,
  type Choice,
  type Opened,
} from './model'
import { Scale } from './Scale'
import { Starts } from './Starts'
import { askFor, useAsked, useFound, useHome, usePlace } from './store'
import { doneIn, waitsIn } from './tidy/model'
import { TidyButton } from './tidy/TidyButton'
import { useTidy, useWanted } from './tidy/useTidy'
import { partOf, parts as useParts } from './use/model'
import { useUses } from './use/useUses'
import { notesOf, useOwners } from './useOwners'

/** This stays as somebody has left it, also on the page of another project. */
const last = {
  /** What is shown where there is no room for both. */
  view: 'list' as 'list' | 'graph',
  by: { machine: 'place', project: 'use' } as Record<'machine' | 'project', By>,
  /** Of the list, once somebody has moved its edge. */
  width: undefined as number | undefined,
}
const none: Shown[] = []
/** What the memories can be grouped by. A project can have a team, too, see `MemberSelect`. */
const ways: Record<'machine' | 'project', By[]> = {
  machine: ['place', 'use', 'client', 'kind'],
  project: ['use', 'kind', 'client'],
}

/**
 * What the agents remember: in all projects, or in one of them. The graph in the middle shows how
 * everything belongs together, and takes something new. The list beside it is there to find and to
 * read, and what is open stands in its place.
 */
export function MemoryPage({
  ctx,
  here,
  project,
}: {
  ctx: AppCtx
  /** The clients on this computer. */
  here: readonly Client[]
  /** Only on the tab of a project. */
  project?: { ctx: Ctx; guides?: Guides }
}) {
  const { t, fmt } = useI18n()
  const { db } = ctx
  const own = project?.ctx.a,
    of = own?.id ?? together,
    side = own ? 'project' : 'machine',
    // The page for all of them can show those of one place only.
    place = own ? '' : ctx.tab
  const { value: home } = useHome(),
    { value: page, problem } = usePlace(of),
    { value: only } = usePlace(place || undefined),
    { used, calm, settled } = useUses(of)
  const [view, setView] = useState(last.view),
    [width, setWidth] = useState(last.width),
    [by, setBy] = useState(last.by[side]),
    [picked, setPicked] = useState(everything),
    [text, write] = useState(''),
    [opened, setOpened] = useState<Opened>(),
    [added, setAdded] = useState(''),
    /** How often the search of the app has handed over a text to write down. */
    [begun, setBegun] = useState(0),
    /** A warning on another page has just led to what happens by itself. */
    [pointed, point] = useState(false)
  const one = useBelow(),
    asGraph = !one || view === 'graph',
    asList = !one || view === 'list'

  /* What is shown */

  const found = useFound(text, own?.id ?? (place || undefined)),
    list: readonly Shown[] = found?.list ?? page?.list ?? none
  const owners = useOwners(page?.list ?? none, own),
    { kind, client } = picked,
    // Before a session has opened one of them, nothing is known about their use.
    usable = !!calm?.list.some((u) => u.reads),
    grouped: By =
      (by === 'member' && !owners.names.size) || (by === 'use' && !usable && settled)
        ? own
          ? 'kind'
          : 'place'
        : by,
    byUse = grouped === 'use' && usable,
    // After the last one is on the list again, nothing is left to check.
    sort = picked.sort === 'check' && !list.some(isLost) ? 'all' : picked.sort
  // A member can leave the team while only its notes are shown.
  const members = useMemo(
      () => picked.members.filter((id) => owners.names.has(id)),
      [picked.members, owners],
    ),
    whose = useMemo(() => notesOf(members, owners), [members, owners])
  const shown = useMemo(
    () => list.filter((m) => fits(m, { sort, kind, place, client, members: whose })),
    [list, sort, kind, place, client, whose],
  )
  const narrowed = !!(found || kind || client || members.length || place) || sort !== 'all',
    lost = shown.filter(isLost).length,
    // Where all are from the same one, its logo on every row says nothing.
    mixed = useMemo(() => new Set(page?.list.map(writerOf)).size > 1, [page]),
    shares = (own ? [own] : db.agents).some((a) => a.sync?.share)
  const matches = useMemo(() => {
    if (!narrowed) return
    // A member without a note is still there on the map.
    const ids = new Set([...shown.map((m) => m.id), ...members.map(hubOf)])
    return (id: string) => ids.has(id)
  }, [shown, narrowed, members])
  const parts = useMemo((): Part[] => {
    const part = (id: string, name: string, list: Shown[]) => ({
      ...{ id, name, list },
      count: fmt.number(list.length),
    })
    // Those with only some of the words, or other forms of them, have a part of their own.
    const near = new Set(found?.list.filter((m) => m.near).map((m) => m.id)),
      full = shown.filter((m) => !near.has(m.id))
    const all = found
      ? [
          {
            ...part('found', t('memory.partFound'), full),
            // More were found than are worth reading.
            ...(found.total > found.list.length && {
              count: t('memory.firstOf', { count: full.length, total: fmt.number(found.total) }),
            }),
          },
          part(
            'near',
            t('memory.partNear'),
            shown.filter((m) => near.has(m.id)),
          ),
        ]
      : byUse && calm
        ? useParts.map((id) => {
            const reads = (m: Shown) => calm.of.get(m.id)?.reads ?? 0
            const own = shown.filter((m) => partOf(calm.of.get(m.id)) === id)
            return part(
              id,
              t(`memoryUse.part_${id}`),
              own.sort((a, b) => reads(b) - reads(a)),
            )
          })
        : [
            part('week', t('memory.partWeek'), shown.filter(isNew)),
            part(
              'earlier',
              t('memory.partEarlier'),
              shown.filter((m) => !isNew(m)),
            ),
          ]
    return all.filter((p) => p.list.length)
  }, [found, shown, byUse, calm, t, fmt])

  /* The places */

  const known = [
    [everywhere, t('memory.global')],
    ...db.agents.map((a) => [a.id, a.name]),
    ...(home?.places ?? []).map((p) => [p.id, placeName(p, db, t)]),
  ]
  // The map is drawn again for every other list of names, so an equal one stays the same.
  const places = useMemo(() => new Map(known as [string, string][]), [JSON.stringify(known)])
  const nameOf = useCallback((id: string) => places.get(id) ?? '', [places])
  const targets = useMemo((): PlaceItem[] => {
    const item = (id: string) => ({ id, name: places.get(id)!, mark: <PlaceMark id={id} /> })
    return [
      ...(own ? [item(own.id)] : []),
      ...[{ id: everywhere, name: t('memory.global'), mark: <Globe />, about: t('memory.allAbout') }],
      // Nothing new can go where the folder is gone.
      ...(home?.places ?? []).filter((p) => p.there && p.id !== own?.id).map((p) => item(p.id)),
    ]
  }, [home, places, own?.id, t])

  /* What is open */

  // The rows and the map keep what they call, so that they are not drawn again for it.
  const count = useMemo(() => countBy(page?.list ?? none), [page])
  const now = useRef({ ctx, opened, place, count })
  now.current = { ctx, opened, place, count }
  const show = useCallback((what?: Opened) => {
    const { opened, count } = now.current
    setOpened(what)
    // One that has written nothing leaves the picture as it is.
    if (what?.kind === 'keeper')
      setPicked((p) => ({ ...p, client: count[what.client] ? what.client : '' }))
    // Closing an agent takes back what opening it has chosen.
    else if (!what && opened?.kind === 'keeper')
      setPicked((p) => (p.client === opened.client ? { ...p, client: '' } : p))
  }, [])
  const read = useCallback((id: string) => show({ kind: 'memory', id }), [show])
  const { value: tidy } = useTidy(own?.id ?? (place || undefined)),
    tidying = opened?.kind === 'tidy'
  useWanted(() => show({ kind: 'tidy' }))
  /** A second click on what is open closes it. */
  const press = useCallback(
    (id: string) => {
      const { opened } = now.current
      if (opened?.kind === 'memory' && opened.id === id) show()
      else read(id)
    },
    [show, read],
  )
  const openKeeper = (client: Client) =>
    show(opened?.kind === 'keeper' && opened.client === client ? undefined : { kind: 'keeper', client })
  const change = useCallback(({ place: to, ...next }: Partial<Choice>) => {
    if (to !== undefined && to !== now.current.place) now.current.ctx.go('machineMemory', to)
    setPicked((p) => ({ ...p, ...next }))
  }, [])
  const showAll = useCallback(() => {
    write('')
    change(everything)
    if (now.current.opened?.kind === 'keeper') setOpened(undefined)
  }, [change])
  const asked = useAsked()
  useEffect(() => {
    if (!asked) return
    askFor()
    if ('open' in asked) {
      showAll()
      read(asked.open)
    } else if ('member' in asked) {
      showAll()
      setOpened(undefined)
      change({ members: [asked.member] })
      setBy((last.by[side] = 'member'))
      // Without a note the graph has nothing to show, and the list says why.
      const has = page?.list.some((m) => m.member === asked.member)
      setView((last.view = has ? 'graph' : 'list'))
    } else if ('show' in asked) {
      setOpened(undefined)
      // Where there is only room for one of them, they are below the list.
      setView((last.view = 'list'))
      point(true)
    } else {
      begin(of, asked.write)
      setBegun((n) => n + 1)
    }
  }, [asked])
  useEffect(() => {
    if (!pointed) return
    const timer = setTimeout(() => point(false), 2600)
    return () => clearTimeout(timer)
  }, [pointed])
  /** A hub narrows the list to what hangs on it. The one in the middle shows everything again. */
  const pick = useCallback(
    ({ by, id }: Group) => {
      setOpened(undefined)
      if (by === 'place') change({ place: id === now.current.place ? '' : id })
      else if (by === 'client')
        setPicked((p) => ({ ...p, client: p.client === id ? '' : (id as Client) }))
      else if (by === 'member')
        setPicked((p) => ({ ...p, members: String(p.members) === id ? [] : [id] }))
      else if (id) setPicked((p) => ({ ...p, kind: p.kind === id ? '' : (id as Choice['kind']) }))
      else showAll()
    },
    [change, showAll],
  )

  /* The graph */

  const made = useMemo(() => doneIn(tidy?.places ?? []), [tidy])
  // While the suggestions are open, it shows only what they are about.
  const onMap = useMemo(() => {
    const changes = tidying ? waitsIn(tidy) : [],
      about = new Set(changes.flatMap((c) => [...c.notes, ...c.proof].map((n) => n.id)))
    // When nothing waits, it is what has got better.
    if (tidying && !changes.length) for (const { id } of made) if (id) about.add(id)
    return about.size ? (id: string) => about.has(id) && (!matches || matches(id)) : matches
  }, [tidying, tidy, made, matches])
  const better = useMemo(
    () => new Map(made.filter((d) => d.auto && d.id && isNew(d)).map((d) => [d.id!, d.at])),
    [made],
  )
  const board = useBoard(of)
  const chosenColors = db.agents.flatMap((a) => (a.icon ? [[a.id, a.icon.color]] : [])),
    figures = useMemo(() => new Map(chosenColors as [string, string][]), [JSON.stringify(chosenColors)])
  const drawn = usePicture(
      of,
      page,
      grouped,
      places,
      own?.name ?? t('memory.whole'),
      figures,
      owners,
      calm,
    ),
    keepers = keepersOf(here, count)
  const counts = useMemo(() => {
    const all = new Map<string, number>()
    for (const m of page?.list ?? none) all.set(ownerOf(m), (all.get(ownerOf(m)) ?? 0) + 1)
    for (const id of owners.together) all.set(id, all.get(everyone) ?? 0)
    return all
  }, [page, owners])

  /** Something new comes to the top of the list, and flies to its place on the graph. */
  function saved({ id, place: at, kind: k, from, member = everyone }: Saved) {
    if (own && at !== own.id) return
    write('')
    change({
      ...(place && place !== at && { place: '' }),
      ...(sort === 'check' && { sort: 'all' }),
      ...(kind && kind !== k && { kind: '' }),
      ...(client && client !== you && { client: '' }),
      ...(whose.length && !whose.includes(member) && { members: [] }),
    })
    setAdded(id)
    board.expect(id, { x: from.left + from.width / 2, y: from.top + from.height / 2 })
  }
  const there = !!added && !!page?.list.some((m) => m.id === added)
  useEffect(() => {
    if (!there) return
    const timer = setTimeout(() => setAdded(''), 2400)
    return () => clearTimeout(timer)
  }, [there, added])

  const chosen = opened?.kind === 'memory' ? opened.id : undefined,
    keeper = opened?.kind === 'keeper' ? opened.client : undefined,
    chosenPlace = home && [home.all, ...home.places].find((p) => p.id === place)
  const looking = !page ? (
      problem ? (
        <Notice kind="warn">{translateText(problem, t)}</Notice>
      ) : (
        <div className="blank memLooking">
          <LoaderCircle className="turning" />
          <p>{t('memory.looking')}</p>
        </div>
      )
    ) : undefined,
    some = !!page?.list.length
  /** Stands in the place of the graph, or of the list where that is alone. */
  const blank: ReactNode =
    looking ??
    (!some && (
      <div className="blank">
        <Bit scene="sleep" />
        <b>{t('memory.empty')}</b>
        <p>{t('memory.toStart')}</p>
      </div>
    ))
  const arrangeBy = (next: By) => setBy((last.by[side] = next))
  const select = (grouped: boolean, group?: () => void) =>
    own &&
    owners.names.size > 0 && (
      <MemberSelect
        {...{ owners, grouped, group }}
        project={own}
        counts={counts}
        chosen={members}
        choose={(members) => change({ members })}
      />
    )
  // The map does not begin with other sizes or another arrangement than those that come a moment later.
  const map = some && settled && (grouped !== 'use' || byUse) ? drawn : undefined,
    arrange = map && (
      <Choices
        label={t('memory.arrange')}
        items={ways[side]
          .filter((id) => id !== 'use' || usable)
          .map((id) => ({ id, name: t(`memory.by_${id}`) }))}
        chosen={grouped}
        choose={arrangeBy}
      >
        {select(grouped === 'member', () => arrangeBy('member'))}
      </Choices>
    )
  /** The one member whose own notes are shown. */
  const alone = whose.length === 1 && whose[0] !== everyone ? whose[0]! : '',
    mode = owners.modes.get(alone),
    mate = project && alone ? { ctx: project.ctx, name: owners.names.get(alone)!, mode } : undefined,
    // Then it is also the one that is told something.
    told = mate && mode && keepsOwn(mode) ? { id: alone, name: mate.name } : undefined
  /** Something else leaves out a part of it. */
  const narrower = !!(found || kind || client) || sort !== 'all'
  const starts = (page: NonNullable<typeof only>) => (
    <Starts ctx={ctx} page={page} project={project} opened={opened} open={show} shown={!some} />
  )
  return (
    <>
      <PageBar
        title={own ? undefined : t('memory.title')}
        lead={!one && arrange}
        facts={
          page && (
            <>
              <Fact>{t(own ? 'memory.count' : 'memory.countAll', { count: page.list.length })}</Fact>
              {!one && map && <Scale of={map.scale} used={byUse} />}
              <Fact>{t('memory.week', { count: page.list.filter(isNew).length })}</Fact>
              {!one && map && map.more > 0 && <span>{t('memory.mapMore', { count: map.more })}</span>}
            </>
          )
        }
      >
        {one && !asGraph && some && <div className="seg">{select(false)}</div>}
        {one && (
          <Choices
            label={t('memory.view')}
            chosen={view}
            choose={(next) => setView((last.view = next))}
            items={[
              { id: 'list', name: t('memory.asList'), icon: List },
              { id: 'graph', name: t('memory.asGraph'), icon: Waypoints },
            ]}
          />
        )}
      </PageBar>
      <MemoryStage
        {...{ board, chosen, pick, by: grouped, count, keepers, shares, keeper, openKeeper }}
        drawn={asGraph ? map : undefined}
        blank={asGraph && blank}
        under={!one}
        top={one && arrange}
        matches={onMap}
        busy={!!tidy?.run}
        used={used}
        waits={asGraph && some && !map}
        project={own}
        open={press}
      >
        <Composer
          key={of + begun + alone}
          eager={begun > 0}
          ctx={ctx}
          of={told ? of + '.' + alone : of}
          member={told}
          hint={
            told
              ? t('memory.addHintMember', { name: told.name })
              : own
                ? t('memory.addHintProject', { name: own.name })
                : t('memory.addHint')
          }
          place={own?.id ?? (targets.some((p) => p.id === place) ? place : everywhere)}
          places={own ? targets.slice(0, 2) : targets}
          here={here}
          saved={saved}
        />
      </MemoryStage>
      {(asList || opened) && (
        <Beside
          name={width ? 'memSide' : 'memSide asGiven'}
          label={t('memory.whole')}
          style={width ? ({ '--side': width + 'px' } as CSSProperties) : undefined}
        >
          <Splitter resize={(next) => setWidth((last.width = next))} />
          <div className="memBook">
            {some && (
              <MemoryFilters
                {...{ list, change, text, write }}
                choice={{ sort, kind, place, client, members: whose }}
                places={own ? undefined : places}
              >
                <TidyButton
                  of={tidy}
                  open={tidying}
                  flip={() => show(tidying ? undefined : { kind: 'tidy' })}
                />
              </MemoryFilters>
            )}
            {chosenPlace && (
              <ChosenPlace ctx={ctx} place={chosenPlace} leave={() => change({ place: '' })} />
            )}
            {project && members.length > 0 && (
              <ChosenMembers
                ctx={project.ctx}
                ids={members}
                owners={owners}
                leave={() => change({ members: [] })}
              />
            )}
            <MemoryList
              projects={db.agents}
              parts={parts}
              nameOf={own || place ? undefined : nameOf}
              chosen={chosen}
              added={added}
              board={board}
              colors={drawn?.colors}
              mixed={mixed}
              better={better}
              used={byUse && !found ? used : undefined}
              open={press}
              aside={
                lost > 0 &&
                sort !== 'check' && (
                  <button
                    className="link"
                    data-ask
                    data-tip={lostTip(t, fmt)}
                    onClick={() => change({ sort: 'check' })}
                  >
                    <TriangleAlert />
                    {t('memory.toCheck', { count: lost })}
                  </button>
                )
              }
            >
              {!asGraph && blank}
              {mate && some && (!narrower || shown.length > 0) && (
                <MemberKnows
                  {...mate}
                  none={!shown.length}
                  shared={page?.list.filter((m) => !m.member).length ?? 0}
                  show={() => change({ members: [alone, everyone] })}
                />
              )}
              {some && !shown.length && (!mate || narrower) && (
                <div className="blank">
                  <SearchX />
                  <b>
                    {found && !found.list.length
                      ? t('memory.foundNone', { text: text.trim() })
                      : t('memory.noMatch')}
                  </b>
                  <button className="btn" onClick={showAll}>
                    {t('memory.showAll')}
                  </button>
                </div>
              )}
              {page && !narrowed && (
                <Gone ctx={ctx} list={page.gone} nameOf={own ? undefined : nameOf} restored={read} />
              )}
            </MemoryList>
            {page &&
              (project ? (
                <>
                  <MemorySwitches
                    ctx={project.ctx}
                    list={page.list}
                    pointed={pointed}
                    showTidy={() => show({ kind: 'tidy' })}
                  />
                  {starts(page)}
                </>
              ) : (
                home && (
                  <>
                    {only && starts(only)}
                    <ShareEverywhere ctx={ctx} />
                    <Keepers
                      list={home.clients.filter((k) => keepers.includes(k.client))}
                      count={count}
                      here={here}
                      shares={shares}
                      chosen={keeper}
                      open={openKeeper}
                      shown={!some}
                    />
                  </>
                )
              ))}
          </div>
          <MemoryPanel
            ctx={ctx}
            opened={opened}
            open={show}
            list={parts.flatMap((p) => p.list)}
            used={used}
            all={page?.list ?? none}
            made={made}
            colors={drawn?.colors}
            {...{ here, shares, count, home }}
            places={targets}
            place={own?.id ?? (place || undefined)}
            project={project}
            pickPlace={own ? undefined : (place) => change({ place })}
          />
        </Beside>
      )}
    </>
  )
}
