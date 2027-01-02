import type { Client, Memory, MemoryKind, MemoryPage, View } from '@fledgent/contracts'
import { Eye, Folder, Pencil } from 'lucide-react'
import { useCallback, useMemo, useRef, useSyncExternalStore, type CSSProperties } from 'react'
import { Bit } from '../../components/Bit'
import { GraphBoard, type Dot, type Frame, type Hub, type Picture } from '../../components/graph/board'
import { Graph } from '../../components/graph/Graph'
import { ink, inksOf } from '../../components/graph/inks'
import { degrees } from '../../components/graph/physics'
import { useI18n } from '../../i18n/I18nProvider'
import { useTheme } from '../../theme/store'
import { AgentAvatar, useIsAgent } from '../agents/AgentAvatars'
import { accentHue, circleHues, clientHue, kindHues, mostCircles, placeHues } from './hues'
import { allKinds, kindIcons } from './kinds'
import { OwnerMark } from './MemberMemory'
import { everyone, everywhere, isNew, ownerOf, writerOf, writers, you, type Writer } from './model'
import { matesOf, type Used } from './use/model'
import type { Owners } from './useOwners'
import { useWriterName, WriterMark } from './Writer'

/** What the memories are grouped by on the map. With `use` it is what sessions open together. */
export type By = 'place' | 'client' | 'kind' | 'member' | 'use'
/** What a hub stands for. The one in the middle stands for all of them. */
export type Group = { by: By; id: string }

/** The name of a hub on the map. */
export const hubOf = (id: string) => 'group ' + id

/** With more than this nobody can see anything any more. The best connected ones stay. */
const mostOnMap = 600
/** So much of its edges belongs to what floats there. With little room, that is in two rows below. */
const frames = {
  roomy: { pad: [70, 26, 96, 26] },
  tight: { pad: [70, 18, 130, 18] },
} satisfies Record<string, Frame>

/** The last maps, so that one looks the same when somebody comes back to it. */
const boards = new Map<string, GraphBoard>()
const keptBoards = 3
export function useBoard(of: string) {
  return useMemo(() => {
    const board = boards.get(of) ?? new GraphBoard()
    boards.delete(of)
    boards.set(of, board)
    if (boards.size > keptBoards) boards.delete(boards.keys().next().value!)
    return board
  }, [of])
}

/** A line between two memories of a list, and with what is used together how much it holds. */
type Line = readonly [from: number, to: number, hold?: number]
/** The memories that fit on a map, and the lines between them. */
function onMap(list: readonly Memory[], lines: readonly Line[], used?: Used) {
  const split = (all: readonly Line[]) => ({
    wires: all.map(([a, b]): [number, number] => [a, b]),
    holds: used && all.map(([, , hold]) => hold!),
  })
  if (list.length <= mostOnMap) return { shown: list, ...split(lines) }
  const degree = degrees(list.length, split(lines).wires),
    worth = (i: number) => used?.of.get(list[i]!.id)?.weight ?? 0
  const best = list
    .map((_, i) => i)
    .sort((a, b) => worth(b) - worth(a) || degree[b]! - degree[a]! || a - b)
  const at = new Map(best.slice(0, mostOnMap).map((i, n) => [i, n]))
  const left = lines.flatMap(([a, b, hold]): Line[] => {
    const from = at.get(a),
      to = at.get(b)
    return from === undefined || to === undefined ? [] : [[from, to, hold]]
  })
  return { shown: best.slice(0, mostOnMap).map((i) => list[i]!), ...split(left) }
}
/** The lines between what is used together. The strongest one is at 1, whatever that means here. */
function tiesOf(list: readonly Memory[], { ties, list: known }: Used): Line[] {
  const at = new Map(list.map((m, i) => [m.id, i])),
    most = Math.max(...ties.map((t) => t[2]), 0.01)
  return ties.flatMap(([a, b, much]): Line[] => {
    const [from, to] = [at.get(known[a]!.id), at.get(known[b]!.id)]
    return from === undefined || to === undefined ? [] : [[from, to, Math.sqrt(much / most)]]
  })
}

export type MemoryPicture = {
  picture: Picture
  groups: ReadonlyMap<string, Group>
  byId: ReadonlyMap<string, Memory>
  /** The color of every memory of the page, also of those that did not fit. */
  colors: ReadonlyMap<string, string>
  /** Three colors of the largest group, from one side of it to the other. They explain the others. */
  scale: readonly string[]
  /** So many more did not fit. */
  more: number
}
/** All memories of a page as dots around what they have in common. */
export function usePicture(
  of: string,
  page: Pick<MemoryPage, 'list' | 'links'> | undefined,
  by: By,
  /** The names of all places. They stay the same object while none of them changes. */
  places: ReadonlyMap<string, string>,
  /** The name for all of them together. */
  whole: string,
  /** The colors that the user has chosen for the figures of projects. */
  figures: ReadonlyMap<string, string>,
  owners: Owners,
  /** How sessions use them. What is used more is larger, whatever they are grouped by. */
  used?: Used,
): MemoryPicture | undefined {
  const { t, fmt } = useI18n(),
    writerName = useWriterName()
  const theme = useTheme()
  return useMemo(() => {
    if (!page) return
    const together = by === 'use' ? used : undefined
    const { shown, wires, holds } = onMap(
      page.list,
      together ? tiesOf(page.list, together) : page.links,
      together,
    )
    const groupsOf = (m: Memory): readonly string[] =>
      by === 'place'
        ? [m.place]
        : by === 'client'
          ? [writerOf(m)]
          : by === 'member'
            ? [ownerOf(m)]
            : by === 'use'
              ? ['']
              : [m.kind]
    const count = new Map<string, number>()
    for (const m of page.list) for (const id of groupsOf(m)) count.set(id, (count.get(id) ?? 0) + 1)
    const order: readonly string[] =
      by === 'client'
        ? writers
        : by === 'use'
          ? []
          : by === 'kind'
            ? allKinds
            : by === 'member'
              ? [...owners.names.keys()]
              : [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)! || (a < b ? -1 : 1))
    const nameOf = (id: string) =>
      by === 'client'
        ? writerName(id as Writer)
        : by === 'kind'
          ? t(`memory.kind_${id as MemoryKind}`)
          : ((by === 'member' ? owners.names : places).get(id) ?? '')
    // Projects hang on what counts in all of them, and the members on what all of them know. Kinds hang
    // on the project, or on all of them.
    const root = { place: everywhere, member: everyone, kind: '', use: '', client: undefined }[by]
    // The whole team is there, also those who have no note yet.
    const own = order.filter((id) => (by === 'member' || count.has(id)) && id !== root)
    const ids = root === undefined ? own : [root, ...own],
      index = new Map(ids.map((id, i) => [id, i]))
    /* The colors: a hue for each group, and what is linked with each other has almost the same one. */
    const scheme = document.documentElement.dataset.scheme === 'light' ? 'light' : 'dark',
      chosen = by === 'place' ? figures : by === 'member' ? owners.colors : undefined,
      dyed = ids.filter((id) => id !== root),
      hues = chosen && placeHues(new Map(dyed.map((id) => [id, count.get(id) ?? 0])), chosen)
    const hueOf = (id: string) =>
      id === root || id === you
        ? accentHue()
        : by === 'client'
          ? clientHue(id as Client)
          : (hues?.get(id) ?? kindHues[id as MemoryKind])
    const on = shown.map((m) => groupsOf(m).map((id) => index.get(id)!)),
      worth = shown.map((m) => used && (used.of.get(m.id)?.weight ?? 0))
    // Circles are no hubs, but each of them has a color like one. They come after the one in the middle.
    const circles: string[][] = []
    for (const m of [...shown].sort((a, b) => weightOf(together, b) - weightOf(together, a))) {
      const circle = together?.of.get(m.id)?.circle ?? mostCircles
      if (circle < mostCircles) (circles[circle] ??= []).push(m.id)
    }
    const circleOf = new Map(circles.flatMap((ids, n) => ids.map((id) => [id, n] as const)))
    const inks = together
      ? inksOf(
          [accentHue(), ...circleHues(Array.from(circles, (ids) => ids ?? []))],
          shown.map((m) => [(circleOf.get(m.id) ?? -1) + 1]),
          wires,
          scheme,
          (i) => worth[i],
        )
      : inksOf(ids.map(hueOf), on, wires, scheme)
    const hubs = ids.map((id, i): Hub => {
      const n = count.get(id)
      return {
        ...{ id: hubOf(id), name: id ? nameOf(id) : whole, root: id === root },
        ...{ count: n ? fmt.number(n) : undefined, color: inks.hubs[i]! },
      }
    })
    const dots = shown.map(
      (m, i): Dot => ({
        ...{ id: m.id, name: m.title, fresh: isNew(m) },
        ...{ on: on[i]!, colors: inks.dots[i]!, worth: worth[i], circle: circleOf.get(m.id) },
      }),
    )
    const byId = new Map(shown.map((m) => [m.id, m])),
      largest = [...own].sort((a, b) => count.get(b)! - count.get(a)!)[0] ?? ids[0] ?? ''
    return {
      picture: {
        ...{ key: `memory.${of}.${by}`, hubs, dots, wires, inks: inks.lines, holds },
        circles: together && inks.hubs.slice(1),
      },
      groups: new Map(ids.map((id) => [hubOf(id), { by, id }])),
      byId,
      colors: new Map([
        ...page.list.map(
          (m) => [m.id, ink(together ? accentHue() : hueOf(groupsOf(m)[0]!), scheme, 0, 0)] as const,
        ),
        ...dots.map((d) => [d.id, d.colors[0]!] as const),
      ]),
      scale:
        together && inks.hubs.length > 1
          ? [1, 2, 3].map((n) => inks.hubs[Math.min(n, inks.hubs.length - 1)]!)
          : [-1, 0, 1].map((tone) => ink(hueOf(largest), scheme, tone)),
      more: page.list.length - shown.length,
    }
  }, [of, page, by, places, whole, figures, owners, used, theme, t, fmt])
}
const weightOf = (used: Used | undefined, { id }: Memory) => used?.of.get(id)?.weight ?? 0

/**
 * Every memory as a dot around what it belongs to, with a line to those that it names. What belongs
 * together has a color in common, and it changes from one circle of linked memories to the next. The
 * more connections, the larger and the stronger.
 */
export function MemoryGraph({
  board,
  drawn: { picture, groups, byId, colors },
  room,
  project,
  matches,
  chosen,
  used,
  open,
  pick,
}: {
  board: GraphBoard
  drawn: MemoryPicture
  /** How much there is around it. */
  room: keyof typeof frames
  /** The project whose memories these are. Without one they are from all of them. */
  project?: View
  /** Those that the filters leave. Missing while there are none. */
  matches?: (id: string) => boolean
  chosen?: string
  used?: Used
  open: (id: string) => void
  /** A click on a hub. */
  pick: (group: Group) => void
}) {
  const { t } = useI18n()
  const face = ({ id, root }: Hub) => {
    const { by, id: of } = groups.get(id)!
    if (by === 'client')
      return (
        <i data-client={of}>
          <WriterMark of={of as Writer} />
        </i>
      )
    if (by === 'member') return <OwnerMark id={of} project={project} size={36} />
    if (root) return project ? <AgentAvatar id={project.id} /> : <Bit />
    if (by === 'place') return <PlaceMark id={of} />
    const Icon = kindIcons[of as MemoryKind]
    return <Icon />
  }
  const act = useCallback(
    (id: string) => {
      const group = groups.get(id)
      if (group) pick(group)
      else open(id)
    },
    [groups, open, pick],
  )
  return (
    <Graph
      board={board}
      picture={picture}
      face={face}
      frame={frames[room]}
      matches={matches}
      chosen={chosen}
      label={t('memory.mapLabel')}
      say={(id) => {
        const m = byId.get(id)
        return m
          ? `${t(`memory.kind_${m.kind}`)}: ${m.title}`
          : (picture.hubs.find((h) => h.id === id)?.name ?? '')
      }}
      open={act}
    >
      <Peek {...{ board, byId, colors, chosen, used }} together={!!picture.circles} />
    </Graph>
  )
}

/** The picture of a project, or of a folder that is none. */
export function PlaceMark({ id }: { id: string }) {
  return useIsAgent(id) ? <AgentAvatar id={id} /> : <Folder />
}

/** A dot with less room to the lower left corner would be below what is said about it. */
const corner = { x: 340, y: 340 }

/** What the dot below the pointer says. It lies in a corner where it does not cover the dot. */
function Peek({
  board,
  byId,
  colors,
  chosen,
  used,
  together,
}: {
  board: GraphBoard
  byId: ReadonlyMap<string, Memory>
  colors: ReadonlyMap<string, string>
  chosen?: string
  used?: Used
  /** The lines are between what is used together. */
  together: boolean
}) {
  const { t, fmt } = useI18n()
  // A row that the pointer is on says the same.
  const near = useSyncExternalStore(
    board.follow,
    () => (board.away ? '' : board.pointed) || board.focused,
  )
  // The panel beside the map already says everything about the one that is open.
  const id = near === chosen ? '' : near
  // The last one stays while it fades.
  const last = useRef<Memory>(undefined)
  const m = byId.get(id) ?? last.current
  last.current = m
  if (!m) return null
  const Icon = kindIcons[m.kind],
    lines = board.linesOf(m.id),
    at = board.fromCorner(m.id),
    use = used?.of.get(m.id),
    mates = together && used ? matesOf(used, m.id).slice(0, 2) : []
  const along = mates.flatMap((mate) => byId.get(mate.id)?.title ?? [])
  return (
    <div
      className="memPeek"
      data-on={byId.has(id) || undefined}
      data-right={(at && at.x < corner.x && at.y < corner.y) || undefined}
      style={{ '--k': colors.get(m.id) } as CSSProperties}
      aria-hidden="true"
    >
      <small>
        <Icon />
        {t(`memory.kind_${m.kind}`)}
        <time>{fmt.moment(m.at)}</time>
      </small>
      <b>{m.title}</b>
      {m.text !== m.title && <p>{m.text}</p>}
      {used && (
        <small className="memPeekUse">
          <Eye />
          {use?.reads
            ? `${t('memoryUse.opened', { count: use.reads })} ${t('memoryUse.inSessions', { count: use.sessions })}`
            : t('memoryUse.never')}
          {!!use?.writes && (
            <>
              <Pencil />
              {t('memoryUse.changed', { count: use.writes })}
            </>
          )}
        </small>
      )}
      {along.length > 0 && <small>{t('memoryUse.with', { names: along.join(' · ') })}</small>}
      {lines > 0 && !together && <small>{t('memory.lines', { count: lines })}</small>}
    </div>
  )
}
