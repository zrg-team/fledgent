import type { TeamNote } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { ArrowRight, Brain, ChevronRight, ListPlus, Lock, Plus, Share2, Tag, Trash2 } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { EditText } from '../../components/EditText'
import { useI18n } from '../../i18n/I18nProvider'
import { useStill } from '../../lib/afterClick'
import { matches } from '../../lib/matches'
import { MemberMap } from '../memory/MemberMap'
import { isStart } from '../memory/model'
import { askFor } from '../memory/store'
import { mostRules } from './Instructions'
import { Menu } from './Menu'
import type { Notes } from './notes'
import { keepsOwn, knowsProject, MemoryChoice } from './MemoryMode'
import { Find, Part, Some, type SectionProps } from './Part'

const longList = 12,
  firstNotes = 12
const fits = (query: string) => (n: TeamNote) => matches(query, n.title, n.text, n.search)

/**
 * Where a member keeps what it learns, and all of it: its own notes as a graph and as a list, and those
 * of the project as far as it knows them.
 */
export function MemberMemory({ m, update, ctx, notes }: SectionProps & { notes: Notes }) {
  const { t, fmt } = useI18n()
  const { busy, problem, request } = notes
  const data = useStill(notes.data)
  // The place for a new note goes away as soon as the note is in the list.
  const [adding, add] = useState<Notes['data']>()
  const [query, search] = useState(''),
    [find, look] = useState(''),
    /** The note that is open, on the graph and below it. */
    [chosen, choose] = useState('')
  /** Those of the project are open. */
  const [all, showAll] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const { mode } = m.memory
  const noted = data?.notes.filter((n) => n.own) ?? [],
    // What it has noted stays while it does not use it, and is back with the mode.
    own = keepsOwn(mode) ? noted : [],
    shared = knowsProject(mode) ? (data?.notes.filter((n) => !n.own) ?? []) : []
  const writing = !!adding && adding === data
  // The map keeps what it calls, so that it is not drawn again for it.
  const now = useRef(data)
  now.current = data
  const flip = useCallback((id: string) => choose((old) => (old === id ? '' : id)), [])
  const point = useCallback(
    (id: string) => {
      // Where the project shares nothing, its notes are only on the page.
      if (!now.current?.notes.some((n) => n.id === id)) {
        askFor({ open: id })
        return ctx.go('memory')
      }
      flip(id)
      requestAnimationFrame(() =>
        list.current?.querySelector('[data-chosen]')?.scrollIntoView({ block: 'nearest' }),
      )
    },
    [flip, ctx.go],
  )
  const fitting = own.filter(fits(query)),
    opened = data?.notes.find((n) => n.id === chosen),
    // One from further down the list, or from the project, comes to its top.
    far = opened && !fitting.slice(0, firstNotes).includes(opened) ? opened : undefined
  const row = (n: TeamNote) =>
    n.own ? (
      <Note key={n.id} n={n} open={n.id === chosen} flip={flip} {...{ m, update, ctx, notes }} />
    ) : (
      <div className="kitRow memberNote" key={n.id} data-chosen={n.id === chosen || undefined}>
        <span className="col">
          {!isStart(n.title, n.text) && <b>{n.title}</b>}
          <span>{n.text}</span>
        </span>
      </div>
    )
  const counts = fmt.list(
    [
      own.length && t('team.notes', { count: own.length }),
      shared.length && t('team.projectCount', { count: shared.length }),
    ].filter((x) => typeof x === 'string'),
  )
  const said = [t(`team.memory_${mode}`), counts].filter(Boolean).join(' · ')
  const about = problem ? (
    <span data-tone="ask">{translateText(problem, t)}</span>
  ) : data ? (
    said
  ) : (
    t('team.load')
  )
  const onPage = (
    <button
      type="button"
      className="link"
      onClick={() => {
        askFor({ member: m.id })
        ctx.go('memory')
      }}
    >
      {t('team.openMemory')}
      <ArrowRight />
    </button>
  )
  return (
    <Part id="memory" name={t('team.memory')} icon={Brain} about={about} aside={onPage}>
      {problem && (
        <small className="kitWord" role="alert" data-tone="ask">
          {translateText(problem, t)}
        </small>
      )}
      <MemoryChoice {...{ ctx, m, update }} />
      {!!own.length && (
        <MemberMap member={m.id} project={ctx.a} chosen={chosen} open={point} changed={notes.look} />
      )}
      {own.length > longList && <Find value={query} set={search} />}
      <div className="memberNotes" ref={list}>
        {far && row(far)}
        <Some first={firstNotes}>{fitting.filter((n) => n !== far).map(row)}</Some>
      </div>
      {data && keepsOwn(mode) && !own.length && (
        <small className="kitWord">{t('team.growsAlone', { name: m.name })}</small>
      )}
      {!keepsOwn(mode) && !!noted.length && (
        <small className="kitWord">{t('team.keptNotes', { count: noted.length })}</small>
      )}
      {!keepsOwn(mode) ? null : writing ? (
        <div className="kitRow memberNote">
          <EditText
            value=""
            label={t('team.note')}
            placeholder={t('team.note')}
            styled
            lines
            max={16000}
            focus
            save={(text) => request({ op: 'add', text })}
            left={() => add(undefined)}
          />
        </div>
      ) : (
        <button type="button" className="kitAdd" disabled={!data || busy} onClick={() => add(data)}>
          <Plus />
          {t('team.addNote')}
        </button>
      )}
      {!!shared.length && (
        <div className="kitRow">
          <button type="button" className="toolsOf" aria-expanded={all} onClick={() => showAll(!all)}>
            <ChevronRight />
            <span className="col">
              <span>{t('team.fromProject')}</span>
              <small>{fmt.number(shared.length)}</small>
            </span>
          </button>
        </div>
      )}
      {all && !!shared.length && (
        <div className="kitShared">
          {shared.length > longList && <Find value={find} set={look} />}
          {shared.filter((n) => n !== far && fits(find)(n)).map(row)}
        </div>
      )}
      {!!own.length && (
        <small className="kitWord">{t(data?.shared === false ? 'team.shareOff' : 'team.private')}</small>
      )}
    </Part>
  )
}

/** One line until it is opened. Everything in it can be changed where it stands then. */
function Note({
  n,
  m,
  ctx,
  update,
  notes,
  open,
  flip,
}: SectionProps & { n: TeamNote; notes: Notes; open: boolean; flip: (id: string) => void }) {
  const { t } = useI18n()
  const { data, busy, request } = notes
  const [named, name] = useState(false)
  // Most notes have no title of their own. It is the start of the text then, and follows it.
  const titled = !isStart(n.title, n.text)
  const { id, seen, text } = n
  const edit = (change: Partial<TeamNote>) =>
    request({ op: 'edit', id, seen, text, title: titled ? n.title : '', ...change })
  const { servers } = m
  const tools = (ctx.a.freehand?.routes ?? [])
    .filter(
      (r) =>
        r.enabled && (servers.project || servers.own.includes(r.name)) && !servers.off.includes(r.name),
    )
    .flatMap((r) => r.tools?.map((tool) => ({ server: r.name, tool: tool.name })) ?? [])
  const nameOf = ({ server, tool }: (typeof tools)[number]) => server + ' / ' + tool
  function lock(chosen: string) {
    const found = tools.find((x) => nameOf(x) === chosen)
    if (!found) return
    const { server, tool } = found
    void update(({ servers: now }) => ({
      servers: { ...now, tools: { ...now.tools, [server]: { ...now.tools[server], [tool]: false } } },
    }))
  }
  return (
    <div className="kitRow memberNote" data-chosen={open || undefined}>
      <button
        type="button"
        className="memberNoteFlip"
        aria-expanded={open}
        aria-label={open ? n.title : undefined}
        onClick={() => flip(id)}
      >
        <ChevronRight />
        {!open && <span className="cut">{n.title}</span>}
      </button>
      {open && (
        <span className="col">
          {(titled || named) && (
            <EditText
              name="memberNoteTitle"
              value={titled ? n.title : ''}
              label={t('team.noteTitle')}
              placeholder={t('team.noteTitle')}
              max={160}
              save={(title) => edit({ title })}
            />
          )}
          <EditText
            value={text}
            label={n.title}
            styled
            lines
            most={6}
            max={16000}
            needed
            save={(next) => edit({ text: next })}
          />
          {named && (
            <span className="memberNoteWords">
              <small>{t('memory.searchField')}</small>
              <EditText
                value={n.search ?? ''}
                label={t('memory.searchField')}
                placeholder={t('memory.searchHint')}
                max={600}
                save={(search) => edit({ search })}
              />
            </span>
          )}
        </span>
      )}
      <Menu
        small
        label={t('projects.more', { name: n.title })}
        items={[
          {
            icon: ListPlus,
            name: t('team.makeRule'),
            disabled: m.always.length >= mostRules || text.length > 160,
            run: () =>
              void update((now) => ({ always: [...now.always, text.trim().replace(/\s+/g, ' ')] })),
          },
          {
            icon: Lock,
            name: t('team.lock'),
            disabled: !tools.length,
            list: { items: tools.map((x) => ({ id: nameOf(x) })), pick: lock },
          },
          {
            icon: Share2,
            name: t('team.share'),
            disabled: busy || data?.shared === false,
            run: () => void request({ op: 'share', id, seen }),
          },
          {
            icon: Tag,
            name: t('team.noteWords'),
            run: () => {
              name(!named || !open)
              if (!open) flip(id)
            },
          },
          {
            icon: Trash2,
            name: t('common.remove'),
            danger: true,
            disabled: busy,
            run: () => void request({ op: 'delete', id, seen }),
          },
        ]}
      />
    </div>
  )
}
