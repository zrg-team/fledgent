import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Folder,
  FolderOpen,
  GraduationCap,
  LayoutGrid,
  PenLine,
  Sparkles,
  UserRoundPlus,
  UsersRound,
} from 'lucide-react'
import type { TeamMember, TeamBook, TeamSources, View } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { Modal } from '../../components/Modal'
import { demo, teamRequest } from '../../services/api'
import { names } from '../../lib/clients'
import { catalogFor } from './catalog'
import { make, roleOf, uniform, available } from './model'
import { copyProfile } from './kitItem'
import { Picture } from './Picture'
import { leaveChat, questionRequest, teamOf } from './store'
import { draftContext, editContext } from './draft'
import { addressed } from './questionModel'

export type AddTab = 'roles' | 'createWithAI' | 'teams' | 'projects' | 'files'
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
  add,
}: {
  ctx: Ctx
  start: (tab: AddTab) => void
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
        <button className="btn" onClick={() => start('roles')}>
          <UserRoundPlus />
          {t('team.pick')}
        </button>
        <button className="btn primary" onClick={() => start('createWithAI')}>
          <Sparkles />
          {t('team.createWithAI')}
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
  close,
}: {
  ctx: Ctx
  tab: AddTab
  book: TeamBook
  add: AddMembers
  setup: (question?: string, prompt?: string) => void
  close: () => void
}) {
  const { t, locale } = useI18n(),
    { a } = ctx
  const [view, pick] = useState(tab),
    [mixed, mix] = useState(false)
  const [text, write] = useState('')
  const [saving, wait] = useState(false)
  const closed = useRef(false)
  useEffect(
    () => () => {
      closed.current = true
    },
    [],
  )
  const cost = demo ? t('questions.demo') : t('team.draftCost', { client: names[a.client] })
  async function begin() {
    if (saving) return
    if (!text.trim()) return setup()
    const { targets, unknown } = addressed(text, book.members)
    const target = book.members.find((m) => m.id === targets[0])
    if (targets.length > 1 || unknown) return setup(undefined, text)
    const key = 'q-' + crypto.randomUUID()
    wait(true)
    try {
      await questionRequest(
        {
          op: 'teamAsk',
          mode: 'describe',
          text: text.trim(),
          locale,
          id: a.id,
          key,
          members: [],
          draft: target ? editContext(a, target, book.revision) : draftContext(a),
        },
        a.client,
      )
      if (closed.current) return leaveChat(ctx, key, key)
      void ctx.terminals.refresh()
      setup(key)
    } catch (error) {
      ctx.fail(error)
    } finally {
      wait(false)
    }
  }
  const { roles } = catalogFor(locale)
  const join = (id: string) =>
    add([
      make(
        roles.find((r) => r.role === id),
        book.members,
        a,
        mixed,
      ),
    ])
  return (
    <Modal title={t('team.add')} name="teamPage wide" busy={saving} close={close}>
      <div className="body">
        <div className="between wrap adds" inert={saving}>
          <div className="seg">
            {(
              [
                ['roles', UsersRound],
                ['createWithAI', Sparkles],
                ['teams', LayoutGrid],
                ['projects', Folder],
                ['files', FolderOpen],
              ] as const
            ).map(([k, Icon]) => (
              <button
                key={k}
                className={k === 'createWithAI' ? 'aiSetup' : undefined}
                aria-pressed={view === k}
                onClick={() => (k === 'createWithAI' ? setup(undefined, text) : pick(k))}
              >
                <Icon />
                {t(`team.${k}`)}
              </button>
            ))}
          </div>
          {['roles', 'teams'].includes(view) && (
            <label className="flex mixedCharacters">
              <input type="checkbox" checked={mixed} onChange={(e) => mix(e.target.checked)} />
              {t('team.mixed')}
            </label>
          )}
        </div>
        {view === 'roles' && (
          <form
            className="describe"
            onSubmit={(e) => {
              e.preventDefault()
              void begin()
            }}
          >
            <label className="field">
              <PenLine />
              <input
                aria-label={t('team.describe')}
                placeholder={t(book.members.length ? 'team.createOrEdit' : 'team.describe')}
                maxLength={4000}
                readOnly={saving}
                value={text}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <button
              className="btn primary"
              disabled={saving}
              aria-description={cost}
              data-tip={cost}
            >
              <Sparkles />
              {t(saving ? 'team.pending' : text.trim() ? 'team.askDraft' : 'team.openDraft')}
            </button>
          </form>
        )}
        {view === 'teams' ? (
          <Sets project={a} members={book.members} add={add} mixed={mixed} />
        ) : view === 'projects' ? (
          <FromProject ctx={ctx} book={book} add={add} />
        ) : view === 'files' ? (
          <FromFiles ctx={ctx} book={book} add={add} />
        ) : view === 'roles' ? (
          <>
            {(['code', 'word', 'picture'] as const).map((group) => (
              <section key={group} className="col">
                <div className="group">
                  <h3>{t(`team.${group}`)}</h3>
                </div>
                <div className="roles">
                  {group === 'code' && (
                    <button className="role blank" onClick={() => join('blank')}>
                      <UserRoundPlus />
                      <span className="col">
                        <b>{t('team.new')}</b>
                        <small>{t('team.blank')}</small>
                      </span>
                    </button>
                  )}
                  {roles
                    .filter((r) => r.group === group)
                    .map((r) => (
                      <button className="role" key={r.role} onClick={() => join(r.role)}>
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
                        {book.members.some((m) => m.role === r.role) && <Check className="here" />}
                      </button>
                    ))}
                </div>
              </section>
            ))}
          </>
        ) : null}
      </div>
    </Modal>
  )
}
