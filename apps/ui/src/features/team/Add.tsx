import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Folder,
  FolderOpen,
  GraduationCap,
  LayoutGrid,
  SearchX,
  Sparkles,
  UserRoundPlus,
  UsersRound,
} from 'lucide-react'
import {
  hasWords,
  wordsOf,
  type TeamMember,
  type TeamBook,
  type TeamSources,
  type View,
} from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { Modal } from '../../components/Modal'
import { SearchBox } from '../../components/shelf/SearchBox'
import { demo, teamRequest } from '../../services/api'
import { names } from '../../lib/clients'
import { catalogFor } from './catalog'
import { make, roleOf, uniform, available } from './model'
import { copyProfile } from './kitItem'
import { Picture } from './Picture'
import { teamOf } from './store'

export type AddTab = 'roles' | 'teams' | 'projects' | 'files'
type AddMembers = (list: TeamMember[], one?: boolean) => void

function Lineup({
  ids,
  project,
  mixed = false,
}: {
  ids: string[]
  project: View
  mixed?: boolean
}) {
  return (
    <span className="lineup">
      {ids.map((id) => (
        <Picture
          key={id}
          member={{ look: uniform(roleOf(id)!, mixed) }}
          project={project}
          size={56}
        />
      ))}
    </span>
  )
}
function Sets({
  project,
  members,
  add,
  mixed = false,
}: {
  project: View
  members: TeamMember[]
  add: AddMembers
  mixed?: boolean
}) {
  const { locale } = useI18n()
  const { roles, sets } = catalogFor(locale)
  return (
    <div className="sets">
      {sets.map(([name, line, ids]) => {
        const missing = ids.filter((id) => !members.some((m) => m.role === id))
        return (
          <button
            key={name}
            className="set"
            disabled={!missing.length}
            onClick={() => {
              const rows: TeamMember[] = []
              for (const id of missing)
                rows.push(
                  make(
                    roles.find((r) => r.role === id),
                    [...members, ...rows],
                    project,
                    mixed,
                  ),
                )
              add(rows, false)
            }}
          >
            <Lineup ids={ids} project={project} mixed={mixed} />
            <span className="between">
              <span className="col">
                <b>{name}</b>
                <small>{line}</small>
              </span>
              <span className="count">{missing.length || <Check size={14} />}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
export function First({
  ctx,
  start,
  setup,
  add,
}: {
  ctx: Ctx
  start: (tab: AddTab) => void
  setup: () => void
  add: AddMembers
}) {
  const { t } = useI18n()
  return (
    <div className="first">
      <Lineup ids={['tester', 'designer', 'builder', 'reviewer', 'writer']} project={ctx.a} />
      <h1>{t('team.empty', { project: ctx.a.name })}</h1>
      <p>{t('team.intro')}</p>
      <Sets project={ctx.a} members={[]} add={add} />
      <div className="buttonRow flex wrap" data-foot>
        <button className="btn" onClick={() => start('projects')}>
          <Folder />
          {t('team.others')}
        </button>
        <button className="btn" onClick={() => start('files')}>
          <FolderOpen />
          {t('team.files')}
        </button>
        <button className="btn" onClick={() => setup()}>
          <Sparkles />
          {t('team.createWithAI')}
        </button>
        <button className="btn primary" onClick={() => start('roles')}>
          <UserRoundPlus />
          {t('team.pick')}
        </button>
      </div>
    </div>
  )
}

function FromProject({ ctx, book, add }: { ctx: Ctx; book: TeamBook; add: AddMembers }) {
  const { t } = useI18n()
  const all = ctx.db.agents.filter((a) => a.id !== ctx.a.id)
  const [id, pick] = useState(all[0]?.id),
    [list, set] = useState<TeamMember[]>()
  const [copyRights, includeRights] = useState(false)
  const source = all.find((a) => a.id === id)
  useEffect(() => {
    if (!id) return
    let gone = false
    set(undefined)
    includeRights(false)
    const result = demo
      ? Promise.resolve(teamOf(id))
      : teamRequest<TeamBook>({ op: 'teamRead', id })
    result
      .then((data) => {
        if (!gone) set(data.members)
      })
      .catch(ctx.fail)
    return () => {
      gone = true
    }
  }, [id])
  const copy = (selected: TeamMember[]) => {
    const rows: TeamMember[] = []
    for (const original of selected) {
      const m = copyProfile(original)
      rows.push({
        ...m,
        id: 'm-' + crypto.randomUUID(),
        name: available(m.name, [...book.members, ...rows]),
        servers: copyRights
          ? m.servers
          : {
              ...m.servers,
              right: m.servers.right === 'all' ? 'ask' : m.servers.right,
              rights: Object.fromEntries(
                Object.entries(m.servers.rights).map(([name, level]) => [
                  name,
                  level === 'all' ? 'ask' : level,
                ]),
              ),
            },
      })
    }
    add(rows, rows.length === 1)
  }
  if (!source) return <p>{t('team.noneFound')}</p>
  return (
    <>
      <p>
        {t('team.newCopy')} {t('team.privateCopy')}
      </p>
      <select aria-label={t('team.projects')} value={id} onChange={(e) => pick(e.target.value)}>
        {all.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      {!list ? (
        <p>{t('team.load')}</p>
      ) : !list.length ? (
        <p>{t('team.noTeam')}</p>
      ) : (
        <>
          {list.some(
            (m) => m.servers.right === 'all' || Object.values(m.servers.rights).includes('all'),
          ) && (
            <label className="flex">
              <input
                type="checkbox"
                checked={copyRights}
                onChange={(event) => includeRights(event.target.checked)}
              />
              {t('team.copyRights')}
            </label>
          )}
          <div className="roles">
            {list.map((m) => (
              <button key={m.id} className="role" onClick={() => copy([m])}>
                <Picture project={source} member={m} size={56} />
                <span className="col">
                  <b>{m.name}</b>
                  <small>{m.title}</small>
                </span>
              </button>
            ))}
          </div>
          <button className="btn primary" onClick={() => copy(list)}>
            {t('team.import')} · {list.length}
          </button>
        </>
      )}
    </>
  )
}
function FromFiles({ ctx, book, add }: { ctx: Ctx; book: TeamBook; add: AddMembers }) {
  const { t } = useI18n()
  const [files, set] = useState<TeamSources>()
  useEffect(() => {
    if (demo) {
      set([])
      return
    }
    void teamRequest<TeamSources>({ op: 'teamSources', id: ctx.a.id }).then(set).catch(ctx.fail)
  }, [ctx.a.id])
  return (
    <>
      <p>{t('team.sources')}</p>
      {!files ? (
        <p>{t('team.load')}</p>
      ) : !files.length ? (
        <p>{t('team.noneFound')}</p>
      ) : (
        files.map((f, i) => (
          <details key={i}>
            <summary>
              {f.name} · {names[f.client]}
            </summary>
            <pre className="teamSource">{f.prompt}</pre>
            <button
              className="btn primary"
              onClick={() => {
                const m = make(undefined, book.members, ctx.a)
                add([
                  {
                    ...m,
                    ...f,
                    title: f.title.slice(0, 64),
                    name: available(f.name, book.members),
                    base: { ...m.base!, prompt: f.prompt },
                  },
                ])
              }}
            >
              {t('team.import')}
            </button>
          </details>
        ))
      )}
    </>
  )
}

export function Add({
  ctx,
  tab,
  book,
  add,
  setup,
  saving,
  close,
}: {
  ctx: Ctx
  tab: AddTab
  book: TeamBook
  add: AddMembers
  setup: () => void
  saving: boolean
  close: () => void
}) {
  const { t, locale } = useI18n(),
    { a } = ctx
  const [view, pick] = useState(tab),
    [mixed, mix] = useState(false)
  const [query, setQuery] = useState('')
  const [preview, select] = useState<TeamMember>()
  const search = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (view === 'roles') search.current?.focus({ preventScroll: true })
  }, [view])
  const { roles, lessons } = catalogFor(locale)
  const words = wordsOf(query)
  const matches = words.length
    ? roles.filter((r) =>
        hasWords(
          [r.title, r.name, r.about, r.role, ...r.skills.map((id) => lessons[id])].join(' '),
          words,
        ),
      )
    : roles

  function filter(text: string) {
    select(undefined)
    setQuery(text)
    results.current?.scrollTo(0, 0)
  }
  function clear() {
    filter('')
    search.current?.focus()
  }
  function changeMixed(checked: boolean) {
    mix(checked)
    const role = preview && roles.find((r) => r.role === preview.role)
    if (role) select(make(role, book.members, a, checked))
  }
  return (
    <Modal
      title={t('team.add')}
      name={'teamPage wide' + (view === 'roles' ? ' rolePicker' : '')}
      busy={saving}
      close={close}
    >
      <div className="body adds" inert={saving}>
        <div className="between wrap addSources">
          <div className="seg">
            {(
              [
                ['roles', UsersRound],
                ['teams', LayoutGrid],
                ['projects', Folder],
                ['files', FolderOpen],
              ] as const
            ).map(([k, Icon]) => (
              <button
                key={k}
                aria-pressed={view === k}
                onClick={() => {
                  select(undefined)
                  pick(k)
                }}
              >
                <Icon />
                {t(`team.${k}`)}
              </button>
            ))}
          </div>
          {['roles', 'teams'].includes(view) && (
            <label className="flex mixedCharacters">
              <input
                type="checkbox"
                checked={mixed}
                onChange={(e) => changeMixed(e.target.checked)}
              />
              {t('team.mixed')}
            </label>
          )}
        </div>
        {view === 'teams' ? (
          <Sets project={a} members={book.members} add={add} mixed={mixed} />
        ) : view === 'projects' ? (
          <FromProject ctx={ctx} book={book} add={add} />
        ) : view === 'files' ? (
          <FromFiles ctx={ctx} book={book} add={add} />
        ) : (
          <>
            <SearchBox
              ref={search}
              label={t('team.searchRoles')}
              placeholder={t('team.searchRoles')}
              value={query}
              change={filter}
              clear={clear}
            />
            <div className="roleResults" ref={results}>
              {!matches.length && (
                <div className="roleEmpty">
                  <SearchX />
                  <h3>{t('team.noRoles')}</h3>
                  <button className="link" onClick={clear}>
                    {t('common.clearSearch')}
                  </button>
                </div>
              )}
              {(['code', 'word', 'picture'] as const).map((group) => {
                const rows = matches.filter((r) => r.group === group)
                if (!rows.length) return null
                return (
                  <section key={group}>
                    <h3>{t(`team.${group}`)}</h3>
                    <div className="roles">
                      {rows.map((r) => (
                        <button
                          className="role"
                          key={r.role}
                          aria-pressed={preview?.role === r.role}
                          onClick={() =>
                            select(
                              preview?.role === r.role
                                ? undefined
                                : make(r, book.members, a, mixed),
                            )
                          }
                        >
                          <Picture member={{ look: uniform(r, mixed) }} project={a} size={56} />
                          <span className="col">
                            <b>{r.title}</b>
                            <small>{r.about}</small>
                            <span className="brings">
                              <span>
                                <GraduationCap />
                                {r.skills.length}
                              </span>
                              {r.name}
                            </span>
                          </span>
                          {book.members.some((m) => m.role === r.role) && (
                            <Check className="here" aria-label={t('team.onTeam')} />
                          )}
                        </button>
                      ))}
                    </div>
                  </section>
                )
              })}
            </div>
            <div className="roleFooter">
              {preview ? (
                <>
                  <div className="rolePreview" role="status">
                    <Picture member={preview} project={a} size={40} />
                    <span className="col">
                      <b>
                        {preview.name}
                        {preview.title && ' · ' + preview.title}
                      </b>
                      <small>
                        {preview.skills.own.map((id) => lessons[id]).join(' · ') ||
                          t('team.norole')}
                      </small>
                    </span>
                  </div>
                  <button className="btn" onClick={() => select(undefined)}>
                    {t('common.cancel')}
                  </button>
                  <button className="btn primary" disabled={saving} onClick={() => add([preview])}>
                    <UserRoundPlus />
                    {t(saving ? 'team.pending' : 'team.add')}
                  </button>
                </>
              ) : (
                <>
                  <small role="status">
                    {matches.length === 1
                      ? t('team.oneRole')
                      : t('team.roleCount', { n: matches.length })}
                  </small>
                  <button className="btn" onClick={() => select(make(undefined, book.members, a))}>
                    <UserRoundPlus />
                    {t('team.blank')}
                  </button>
                  <button className="btn aiSetup" onClick={() => setup()}>
                    <Sparkles />
                    {t('team.createWithAI')}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
