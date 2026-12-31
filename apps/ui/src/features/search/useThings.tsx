import {
  hasWords,
  wordsOf,
  type FoundFile,
  type FoundFiles,
  type MatchedFolder,
  type FoundName,
  type Marks,
} from '@fledgent/contracts'
import { ChevronsUpDown, Folder, Globe, PencilLine } from 'lucide-react'
import { useMemo } from 'react'
import { isMain } from '../../app/context'
import type { useController } from '../../app/useController'
import { useI18n } from '../../i18n/I18nProvider'
import { fromMark, within } from '../../lib/marks'
import { useLocal } from '../../lib/useLocal'
import { finder, memory, storage, terminal } from '../../services/api'
import { kindIcons } from '../memory/kinds'
import { goesOn, isEverywhere, placeOf } from '../memory/model'
import { askFor, useHome } from '../memory/store'
import { fileOf, folderOf, icons } from '../preview/model'
import { StoredMark } from '../terminals/Mark'
import { keyOf } from '../terminals/model'
import { isWord } from '../terminals/useChats'
import { openFile, openSession } from './open'
import { rank, settle, shorten, type Group } from './rank'
import { gap, says, useKnown, type Known } from './useKnown'
import { useTyped } from './useTyped'

export type Scope = 'project' | 'all'
export type Thing = Known & {
  score: number
  loose?: boolean
  marks?: Marks
  partMarks?: Marks
  noteMarks?: Marks
  /** Its text is a line of a file. */
  line?: boolean
  /** The box stays open, because it only shows more. */
  stays?: boolean
}
export type Part = { group: Group; rows: Thing[]; total?: number }

/** At first the newest sessions, all projects and what can be done. With words, what fits them best. */
const atFirst = { sessions: 3, projects: 6, files: 5 }
/** So many are asked for. More would not be read, and the next word brings a better one up. */
const most = { names: 200, files: 60, lines: 30, earlier: 20, memories: 20 }
/** A name is compared up to this length. */
const long = 200
/** So long nothing is typed before these are asked, in milliseconds. The later ones read more. */
const wait = { near: 110, text: 120, said: 350 }
/** Of one file, so that others are seen as well. */
const places = 2

/** Everything that a word can lead to: in the open project, or in the whole app. */
export function useThings(
  app: ReturnType<typeof useController>,
  text: string,
  scope: Scope,
  opened: ReadonlySet<Group>,
  act: { open: (group: Group) => void; everywhere: () => void },
) {
  const { t, fmt } = useI18n()
  const { ctx, page } = app,
    { db, terminals, outside, go } = ctx
  const inAgent = isMain(page) ? undefined : ctx.a,
    only = scope === 'project' && !!inAgent,
    project = only ? inAgent.id : undefined
  const said = text.trim(),
    words = wordsOf(text)
  const { sessions, projects, acts, pages, here, looks, knows } = useKnown(app, inAgent, only)
  const all = [...sessions, ...projects, ...acts, ...pages, ...here, ...looks, ...knows]
  const known = only ? [...sessions, ...acts, ...here, ...knows] : all
  const nameOf = (id: string | null | undefined) =>
    only ? undefined : db.agents.find((a) => a.id === id)?.name
  /** The name of a question. The same words mean something else in another place. */
  const about = (wanted: boolean) => (wanted ? `${project ?? ''} ${said}` : undefined)

  // It is also asked for the whole app, so that the files are known when a word is typed.
  const recent = useTyped(
    `${project ?? ''}`,
    () => finder.files({ text: '', project, count: atFirst.files }),
    { again: (x) => x.reading },
  )
  // Keep the first results while typing. Slower searches join them only for the current query.
  const main = useTyped(
    said ? `${project ?? ''} ${said} ${known.length}` : undefined,
    async () => {
      const names = known.map(({ text, part, note, also }) => ({
        text: text.slice(0, long),
        note: says(part, note).slice(0, long) || undefined,
        also,
      }))
      const asked = { text: said, project, count: most.files }
      const [fits, files] = await Promise.all([
        finder.names({ text: said, names, count: most.names }),
        finder.files(asked).catch((): FoundFiles => ({ list: [], total: 0, reading: false })),
      ])
      return { fits: fits.map((x) => ({ ...x, of: idOf(known[x.at]!) })), files }
    },
    { keep: true, again: (x) => x.files.reading },
  )
  const earlier = useTyped(
      about(!!said),
      () =>
        storage.sessions({
          ...{ agent: project, text: said, own: true, sort: 'new', from: 0, count: most.earlier },
        }),
      { wait: wait.near },
    ),
    remembered = useTyped(
      about(!!said),
      () => memory.find({ text: said, count: most.memories, place: project }),
      { wait: wait.near },
    ),
    lines = useTyped(
      about(isWord(said)),
      () => finder.lines({ text: said, project, count: most.lines }),
      { wait: wait.text, again: (x) => x.reading },
    ),
    // One letter more finds much less, and all conversations are read for it.
    talks = useTyped(
      about(isWord(said) && (said.length > 2 || !/^[\x00-\u024f]*$/.test(said))),
      () => terminal.search({ text: said, agent: project, from: 0 }),
      { wait: wait.said },
    )
  const stored = useLocal(earlier.value)?.list ?? [],
    memories = useLocal(remembered.value)?.list ?? [],
    talked = useLocal(talks.value)?.list ?? []
  const placed = (place: string) => isEverywhere(place) || db.agents.some((a) => a.id === place),
    { value: home } = useHome(memories.some((m) => !placed(m.place)))

  const fileRow = (
    x: (FoundFile | MatchedFolder) & { like?: number },
    open = () => openFile(app, x),
  ): Thing => {
    const Icon = x.kind === 'folder' ? Folder : icons[x.kind],
      name = fileOf(x.path),
      folder = folderOf(x.path),
      from = x.path.length - name.length
    return {
      ...{ group: 'files', key: `file:${x.project}:${x.path}`, face: <Icon /> },
      ...{ score: x.score, loose: x.loose },
      ...{ text: name, marks: within(x.marks, from) },
      ...{ part: folder, partMarks: within(x.marks, 0, folder.length) },
      note: says(
        nameOf(x.project),
        x.like ? t('search.like', { count: x.like }) : undefined,
        said ? undefined : fmt.moment(x.at),
      ),
      run: open,
    }
  }
  const plain = (list: Known[]): Thing[] => list.map((x) => ({ ...x, score: 0 }))

  /** Each slower search can contribute as soon as it has an answer. */
  function later(): Thing[] {
    const rows: Thing[] = []
    for (const x of lines.value?.list ?? []) {
      for (const { line, text, marks } of x.places.slice(0, places))
        rows.push({
          ...fileRow(x, () => openFile(app, x, line)),
          ...{ group: 'text', key: `text:${x.project}:${x.path}:${line}` },
          ...{ text, marks, line: true, part: undefined, partMarks: undefined },
          note: says(nameOf(x.project), `${fileOf(x.path)}:${line}`),
        })
    }
    const seen = new Set([
      ...terminals.list.flatMap((x) => (x.resume ? [keyOf({ client: x.client, key: x.resume })] : [])),
      ...outside.list.map(keyOf),
    ])
    for (const s of stored) {
      if (seen.has(keyOf(s))) continue
      rows.push({
        ...{ group: 'earlier', key: 'earlier:' + s.id, score: 0 },
        face: <StoredMark client={s.client} runs={!!s.runs} />,
        text: s.title ?? s.prompt ?? t('running.untitled'),
        note: says(nameOf(s.agent), fmt.moment(s.used)),
        run: () => openSession(app, s),
      })
    }
    const own = (m: { place: string }) => Number(m.place === inAgent?.id)
    for (const m of memories.toSorted((x, y) => own(y) - own(x))) {
      const Icon = kindIcons[m.kind],
        rest = goesOn(m.title, m.part)
      const [part, partMarks] = fromMark(rest, within(m.partMarks, m.part.length - rest.length))
      rows.push({
        ...{ group: 'memory', key: 'memory:' + m.id, face: <Icon />, score: 0, loose: m.near },
        ...{ text: m.title, marks: m.marks },
        part: hasWords(m.title, words) ? undefined : part,
        partMarks,
        note: only ? undefined : placeOf(m.place, home?.places, db, t),
        run() {
          askFor({ open: m.id })
          go(own(m) ? 'memory' : 'machineMemory')
        },
      })
    }
    for (const s of talked) {
      const hit = s.hits[0]
      if (!hit) continue
      rows.push({
        ...{ group: 'said', key: 'said:' + s.id, score: 0 },
        face: <StoredMark client={s.client} runs={!!s.runs} />,
        text: s.title ?? s.prompt ?? t('running.untitled'),
        part: hit.text,
        partMarks: hit.marks,
        note: says(nameOf(s.agent), fmt.moment(s.used)),
        run: () => openSession(app, s, said, hit),
      })
    }
    return rows
  }
  /** What to do with the words themselves. */
  function last(): Thing[] {
    const rows: Thing[] = []
    // One word is something to look for. More of them can be something to remember.
    if (words.length > 1)
      rows.push({
        ...{ group: 'keep', key: 'keep', face: <PencilLine />, score: 0, marks: [] },
        ...{ text: t('search.remember', { text: said }), note: t('search.rememberHint') },
        run() {
          askFor({ write: said })
          go(inAgent ? 'memory' : 'machineMemory')
        },
      })
    if (only)
      rows.push({
        ...{ group: 'wide', key: 'wide', face: <Globe />, score: 0, marks: [], stays: true },
        text: t('search.tryAll', { text: said }),
        run: act.everywhere,
      })
    return rows
  }

  const byName = useMemo(() => new Map(main.value?.fits.map((x) => [x.of, x])), [main.value])
  let parts: Part[]
  // The first answer to the first letter is only a moment away.
  if (!main.value) {
    // The pages below the files would move when those are there.
    const files = recent.asking ? [] : (recent.value?.list ?? []).map((x) => fileRow(x)),
      below = recent.asking ? [] : plain(here)
    const list = only
      ? [...plain([...sessions.slice(0, atFirst.sessions), ...acts]), ...files, ...below]
      : plain([
          ...sessions.slice(0, atFirst.sessions),
          ...projects.slice(0, atFirst.projects),
          ...acts,
          ...pages,
        ])
    parts = shorten(list, new Set(list.map((x) => x.group)))
  } else {
    const { files } = main.value
    const found = known.flatMap((x): Thing[] => {
      const hit = byName.get(idOf(x))
      return hit ? [marked(x, hit)] : []
    })
    const matches = [...(files.folders?.list ?? []), ...files.list]
    const names = settle([...found, ...matches.map((x) => fileRow(x))])
    const list = [...rank([...names, ...later()], words), ...last()]
    const total: Partial<Record<Group, number>> = {
      files: files.total + (files.folders?.total ?? 0),
      text: lines.value?.total,
    }
    parts = shorten(list, opened).map(({ group, rows, more }): Part => {
      const next: Thing = {
        ...{ group, key: 'more:' + group, face: <ChevronsUpDown />, score: 0, marks: [], stays: true },
        ...{ text: t('search.more'), run: () => act.open(group) },
      }
      const count = total[group] ?? 0
      return {
        group,
        rows: more ? [...rows, next] : rows,
        total: count > rows.length ? count : undefined,
      }
    })
  }
  const slow = [earlier, remembered, lines, talks]
  return {
    parts,
    words,
    /** These are the first rows, before any word. */
    first: !main.value,
    /** The first rows are still about an earlier text. */
    behind: main.asking,
    /** There can be more in a moment. */
    busy: main.asking || !!main.value?.files.reading || (!!said && slow.some((x) => x.asking)),
    /** Not every file was looked through. */
    cut: !!said && !!lines.value?.cut,
  }
}

export const idOf = (x: Known) => x.group + ':' + x.key
/** The marks behind the name are those of both texts there, one after the other. */
function marked(x: Known, { score, loose, marks, note }: FoundName): Thing {
  const { length } = x.part ?? ''
  return {
    ...{ ...x, score, loose, marks, partMarks: within(note, 0, length) },
    noteMarks: within(note, length && length + gap.length),
  }
}
