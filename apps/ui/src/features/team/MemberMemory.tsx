import type { TeamNote } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { Brain, ChevronRight, ListPlus, Lock, Plus, Share2, Tag, Trash2 } from 'lucide-react'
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
import { Find, FromProject, Part, Some, type SectionProps } from './Part'

const longList = 12,
  firstNotes = 12
const fits = (query: string) => (n: TeamNote) => matches(query, n.title, n.text, n.search)

/**
 * What a member has noted for itself, as a graph and as a list, and whether it also knows what the
 * project remembers.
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
  const list = useRef<HTMLDivElement>(null)
  const own = data?.notes.filter((n) => n.own) ?? [],
    shared = data?.notes.filter((n) => !n.own) ?? []
  const { project } = m.memory
  const known = project ? shared.length : 0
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
  const said = fmt.list(
    [
      own.length && t('team.notes', { count: own.length }),
      known && t('team.projectCount', { count: known }),
    ].filter((x) => typeof x === 'string'),
  )
  const about = problem ? (
    <span data-tone="ask">{translateText(problem, t)}</span>
  ) : data ? (
    said || t('team.nothingYet')
  ) : (
    t('team.load')
  )
  return (
    <Part id="memory" name={t('team.memory')} icon={Brain} about={about}>
      {problem && (
        <small className="kitWord" role="alert" data-tone="ask">
          {translateText(problem, t)}
        </small>
      )}
      {!!own.length && (
        <MemberMap
          member={m.id}
          project={ctx.a}
          chosen={chosen}
          open={point}
          enlarge={() => {
            askFor({ member: m.id })
            ctx.go('memory')
          }}
          changed={notes.look}
        />
      )}
      {own.length > longList && <Find value={query} set={search} />}
      <div className="memberNotes" ref={list}>
        {far && row(far)}
        <Some first={firstNotes}>{fitting.filter((n) => n !== far).map(row)}</Some>
      </div>
      {data && !own.length && (
        <small className="kitWord">{t('team.growsAlone', { name: m.name })}</small>
      )}
      {writing ? (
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
      <FromProject
        of={t('team.memory')}
        on={project}
        change={(on) => void update({ memory: { project: on } })}
        used={shared.length ? fmt.number(shared.length) : t('team.nothingYet')}
      >
        {!!shared.length && (
          <>
            {shared.length > longList && <Find value={find} set={look} />}
            {shared.filter((n) => n !== far && fits(find)(n)).map(row)}
          </>
        )}
      </FromProject>
      {(!!own.length || data?.shared === false) && (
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
