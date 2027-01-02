import type { Client, Guides, Memory, MemoryHome } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import type { ReactNode } from 'react'
import type { AppCtx, Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { GuideDetails } from '../guides/GuideDetails'
import { OwnGuide } from '../guides/OwnGuide'
import type { PlaceItem } from './Composer'
import { FileDetails } from './FileDetails'
import { KeeperDetails } from './KeeperDetails'
import { KeeperHere } from './KeeperHere'
import { MemoryDetails } from './MemoryDetails'
import { MemoryOpen, type Steps } from './MemoryOpen'
import { everywhere, placeOf, type Opened } from './model'
import { usePlace } from './store'
import type { Made } from './tidy/model'
import { TidyPanel } from './tidy/TidyPanel'
import type { Used } from './use/model'
import { useFull } from './useFull'

/** What is open: a memory, a file, an agent, what could be better, or what else a session reads. */
export function MemoryPanel({
  ctx,
  opened,
  open,
  list,
  all,
  made,
  used,
  colors,
  here,
  shares,
  count,
  home,
  places,
  place,
  project,
  pickPlace,
}: {
  ctx: AppCtx
  opened?: Opened
  open: (what?: Opened) => void
  /** What the list shows, in its order. */
  list: readonly { id: string }[]
  /** All memories of the page, also those that the list leaves out. */
  all: readonly Memory[]
  /** What was improved here lately. */
  made: readonly Made[]
  /** How sessions use them. */
  used?: Used
  /** The colors of the memories on the graph. */
  colors?: ReadonlyMap<string, string>
  /** The clients on this computer. */
  here: readonly Client[]
  /** All clients write to one memory. */
  shares: boolean
  /** How many of the memories each one has written. */
  count: Record<Client, number>
  home?: MemoryHome
  /** Where a memory can count. */
  places: PlaceItem[]
  /** The only place whose memories are shown, if there is one. */
  place?: string
  /** Only on the tab of a project. */
  project?: { ctx: Ctx; guides?: Guides }
  /** Shows only the memories of a place. */
  pickPlace?: (id: string) => void
}) {
  const { t } = useI18n()
  const item = opened?.kind === 'memory' || opened?.kind === 'file' ? opened.id : undefined
  const found = useFull(item)
  // Who reads a file for all projects is known there.
  const { value: whole } = usePlace(
    opened?.kind === 'file' || (opened?.kind === 'keeper' && !project) ? everywhere : undefined,
  )
  const toList = { name: t('memory.back'), go: () => open(undefined) }
  const panel = (of: string, body: ReactNode, back = toList, steps?: Steps) => (
    <MemoryOpen of={of} back={back} steps={steps}>
      {body}
    </MemoryOpen>
  )
  if (!opened) return null
  if (opened.kind === 'keeper') {
    const keeper = home?.clients.find((k) => k.client === opened.client)
    if (!home || !keeper) return null
    const is = { ctx, keeper, here: here.includes(keeper.client), shares }
    if (project)
      return panel(
        opened.client,
        <KeeperHere
          key={keeper.client}
          {...is}
          list={all}
          colors={colors}
          open={(id) => open({ kind: 'memory', id })}
        />,
      )
    return panel(
      opened.client,
      <KeeperDetails
        key={keeper.client}
        {...is}
        wrote={count[keeper.client]}
        places={[...home.places, home.all]}
        chosen={place}
        pick={pickPlace}
        file={whole?.files.find((f) => f.clients.includes(keeper.client))}
        openFile={(id) => open({ kind: 'file', id })}
      />,
    )
  }
  if (opened.kind === 'tidy')
    return panel(
      'tidy',
      <TidyPanel
        ctx={ctx}
        home={home}
        place={place}
        at={opened.at}
        here={here}
        nameOf={(id) => placeOf(id, home && [home.all, ...home.places], ctx.db, t)}
        open={open}
        openPlace={pickPlace}
      />,
    )
  if (opened.kind === 'own') return project ? panel('own', <OwnGuide ctx={project.ctx} />) : null
  if (opened.kind === 'guide') {
    const file = project?.guides?.files.find((f) => f.path === opened.path)
    return file ? panel(file.path, <GuideDetails ctx={project!.ctx} f={file} />) : null
  }
  // The answer takes a moment. Until then the list stays there.
  if (!found) return null
  const { id, full, problem } = found
  const from = opened.kind === 'memory' ? opened.from : undefined,
    suggestions: Opened | undefined = from === undefined ? undefined : { kind: 'tidy', at: from }
  /** To the list, or to the suggestion that led here. */
  const back = suggestions ? { name: t('tidy.back'), go: () => open(suggestions) } : toList
  if (!full)
    return panel(
      id,
      <>
        <h2>{t('memory.removed')}</h2>
        <p>{problem ? translateText(problem, t) : t('memory.removedBody')}</p>
      </>,
      back,
    )
  if (!full.card)
    return panel(
      id,
      <FileDetails
        key={id}
        ctx={ctx}
        id={id}
        full={full}
        readers={whole?.files.find((f) => f.id === id)?.clients ?? []}
      />,
    )
  const { card } = full,
    at = suggestions ? -1 : list.findIndex((m) => m.id === card.id),
    read = (id: string) => open({ kind: 'memory', id, from })
  return panel(
    card.id,
    <MemoryDetails
      key={card.id}
      ctx={ctx}
      full={full}
      made={made.filter((d) => d.id === card.id)}
      colors={colors}
      used={used}
      all={all}
      here={here}
      places={places}
      open={read}
      openFile={(id) => open({ kind: 'file', id })}
      openPlace={card.place === place || !pickPlace ? undefined : pickPlace}
      team={project?.ctx}
      next={at < 0 ? undefined : (list[at + 1] ?? list[at - 1])?.id}
      close={back.go}
    />,
    back,
    at < 0
      ? undefined
      : {
          ...{ at: at + 1, total: list.length },
          go: (by) => {
            const next = list[at + by]
            if (next) read(next.id)
          },
        },
  )
}
