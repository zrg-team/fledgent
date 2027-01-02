import {
  clients,
  type Client,
  type Memory,
  type MemoryKind,
  type MemoryPage,
  type View,
} from '@fledgent/contracts'
import { Folder } from 'lucide-react'
import { useCallback, useMemo, useRef, useSyncExternalStore, type CSSProperties } from 'react'
import { Bit } from '../../components/Bit'
import { GraphBoard, type Dot, type Frame, type Hub, type Picture } from '../../components/graph/board'
import { Graph } from '../../components/graph/Graph'
import { ink, inksOf } from '../../components/graph/inks'
import { degrees } from '../../components/graph/physics'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { useTheme } from '../../theme/store'
import { AgentAvatar, useIsAgent } from '../agents/AgentAvatars'
import { accentHue, clientHue, kindHues, placeHues } from './hues'
import { allKinds, kindIcons } from './kinds'
import { OwnerMark } from './MemberMemory'
import { everyone, everywhere, isNew, ownerOf } from './model'
import type { Owners } from './useOwners'

/** What the memories are grouped by on the map. */
export type By = 'place' | 'client' | 'kind' | 'member'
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
  // A part of a panel, which the wheel scrolls.
  inside: { pad: [18, 20, 18, 20], scrolls: true },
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

/** The memories that fit on a map, and the lines between them. */
function onMap({ list, links }: Pick<MemoryPage, 'list' | 'links'>) {
  if (list.length <= mostOnMap) return { shown: list, wires: links }
  const degree = degrees(list.length, links)
  const best = list.map((_, i) => i).sort((a, b) => degree[b]! - degree[a]! || a - b)
  const at = new Map(best.slice(0, mostOnMap).map((i, n) => [i, n]))
  const wires = links.flatMap(([a, b]): [number, number][] => {
    const from = at.get(a),
      to = at.get(b)
    return from === undefined || to === undefined ? [] : [[from, to]]
  })
  return { shown: best.slice(0, mostOnMap).map((i) => list[i]!), wires }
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
  /** The member whose memory it is. The others then hang on it. */
  middle?: string,
): MemoryPicture | undefined {
  const { t, fmt } = useI18n()
  const theme = useTheme()
  return useMemo(() => {
    if (!page) return
    const { shown, wires } = onMap(page)
    const groupsOf = (m: Memory): readonly string[] =>
      by === 'place'
        ? [m.place]
        : by === 'client'
          ? m.clients
          : by === 'member'
            ? [ownerOf(m)]
            : [m.kind]
    const count = new Map<string, number>()
    for (const m of page.list) for (const id of groupsOf(m)) count.set(id, (count.get(id) ?? 0) + 1)
    const order: readonly string[] =
      by === 'client'
        ? clients
        : by === 'kind'
          ? allKinds
          : by === 'member'
            ? [...owners.names.keys()]
            : [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)! || (a < b ? -1 : 1))
    const nameOf = (id: string) =>
      by === 'client'
        ? names[id as Client]
        : by === 'kind'
          ? t(`memory.kind_${id as MemoryKind}`)
          : ((by === 'member' ? owners.names : places).get(id) ?? '')
    // Projects hang on what counts in all of them, and the members on what all of them know. Kinds hang
    // on the project, or on all of them.
    const all = { place: everywhere, member: everyone, kind: '', client: undefined }[by],
      root = middle ?? all
    // The whole team is there, also those who have no note yet.
    const team = by === 'member' && middle === undefined
    const own = order.filter((id) => (team || count.has(id)) && id !== root)
    const ids = root === undefined ? own : [root, ...own],
      index = new Map(ids.map((id, i) => [id, i]))
    /* The colors: a hue for each group, and what is linked with each other has almost the same one. */
    const scheme = document.documentElement.dataset.scheme === 'light' ? 'light' : 'dark',
      chosen = by === 'place' ? figures : by === 'member' ? owners.colors : undefined,
      dyed = ids.filter((id) => id !== all),
      hues = chosen && placeHues(new Map(dyed.map((id) => [id, count.get(id) ?? 0])), chosen)
    const hueOf = (id: string) =>
      id === all
        ? accentHue()
        : by === 'client'
          ? clientHue(id as Client)
          : (hues?.get(id) ?? kindHues[id as MemoryKind])
    const on = shown.map((m) => groupsOf(m).map((id) => index.get(id)!)),
      inks = inksOf(ids.map(hueOf), on, wires, scheme)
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
        ...{ on: on[i]!, colors: inks.dots[i]! },
      }),
    )
    const byId = new Map(shown.map((m) => [m.id, m])),
      largest = [...own].sort((a, b) => count.get(b)! - count.get(a)!)[0] ?? ids[0] ?? ''
    return {
      picture: { key: `memory.${of}.${by}`, hubs, dots, wires, inks: inks.lines },
      groups: new Map(ids.map((id) => [hubOf(id), { by, id }])),
      byId,
      colors: new Map([
        ...page.list.map((m) => [m.id, ink(hueOf(groupsOf(m)[0]!), scheme, 0, 0)] as const),
        ...dots.map((d) => [d.id, d.colors[0]!] as const),
      ]),
      scale: [-1, 0, 1].map((tone) => ink(hueOf(largest), scheme, tone)),
      more: page.list.length - shown.length,
    }
  }, [of, page, by, places, whole, figures, owners, middle, theme, t, fmt])
}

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
          <Logo index={clients.indexOf(of as Client)} />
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
      <Peek board={board} byId={byId} colors={colors} chosen={chosen} />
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
}: {
  board: GraphBoard
  byId: ReadonlyMap<string, Memory>
  colors: ReadonlyMap<string, string>
  chosen?: string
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
    at = board.fromCorner(m.id)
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
      {lines > 0 && <small>{t('memory.lines', { count: lines })}</small>}
    </div>
  )
}
