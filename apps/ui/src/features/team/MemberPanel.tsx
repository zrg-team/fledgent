import { clients, loadsOnDemand, type TeamBook, type TeamMember } from '@fledgent/contracts'
import {
  Check,
  ChevronRight,
  Copy,
  Eye,
  ListPlus,
  MessageCircle,
  Play,
  Shirt,
  Sparkles,
  SquareTerminal,
  UserRoundMinus,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Confirm } from '../../components/Confirm'
import { EditText } from '../../components/EditText'
import { Logo } from '../../components/Logo'
import { Pick } from '../../components/Pick'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { clientsHere, isHere } from '../../lib/here'
import { useSettled } from '../../lib/useSettled'
import { Instructions } from './Instructions'
import { Kit } from './Kit'
import { dropped } from './kitItem'
import { MemberMemory } from './MemberMemory'
import { MemberWork, type Unread } from './MemberWork'
import { Menu } from './Menu'
import { valid } from './model'
import { useNotes, type Notes } from './notes'
import { Picture } from './Picture'
import type { OpenSession, Sessions } from './sessions'
import { stage, type Edit, type Saved, type Status, type Tasks } from './Team'
import { TeamApprovals } from './TeamApprovals'
import { Told } from './Told'

type Props = {
  ctx: Ctx
  tasks: Tasks
  book: TeamBook
  member: TeamMember
  /** What it does right now. */
  status: Status
  sessions?: Sessions[string]
  /** Why its finished sessions are missing. */
  unread?: Unread
  openSession: OpenSession
  change: (edit: Edit) => Promise<boolean>
  saving: boolean
  saved?: Saved
  close: () => void
  updateWithAI: () => void
  ask: () => void
  copy: () => void
  remove: () => void
  run: () => void
  give: () => void
  dress: () => void
}

/**
 * Everything about one member, to read and to change. What can be changed is the text itself, and
 * looks like a field only while somebody is at it.
 */
export function MemberPanel({
  ctx,
  member: m,
  tasks,
  book,
  status,
  sessions,
  unread,
  openSession,
  change,
  saving,
  saved,
  close,
  updateWithAI,
  ask,
  copy,
  remove,
  run,
  give,
  dress,
}: Props) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const notes = useNotes(a.id, m.id)
  const [told, tell] = useState(false),
    [failed, fail] = useState(false),
    [loss, risk] = useState<{ names: string[]; edit: Edit }>()
  const canRename = tasks.ready || tasks.off
  const others = book.members.filter((x) => x.id !== m.id)
  async function put(edit: Edit) {
    const done = await change(edit)
    fail(!done)
    return done
  }
  /** What was installed only for this member is deleted with it, so that is asked first. */
  async function update(edit: Edit) {
    const lost = dropped(m, { ...m, ...(typeof edit === 'function' ? edit(m) : edit) })
    if (!lost.length) return put(edit)
    risk({ names: lost, edit })
    return false
  }
  const props = { ctx, m, update }
  return (
    <aside className="memberSide" aria-label={m.name}>
      <div className="sideTop">
        <State {...{ ctx, m, notes, saving, failed, saved, revision: book.revision }} />
        <button
          type="button"
          className="iconBtn"
          aria-label={t('team.updateWithAI')}
          data-tip={t('team.updateWithAI')}
          disabled={saving}
          onClick={updateWithAI}
        >
          <Sparkles aria-hidden />
        </button>
        <Menu
          label={t('projects.more', { name: m.name })}
          items={[
            { icon: Copy, name: t('team.duplicate'), disabled: saving, run: copy },
            {
              icon: UserRoundMinus,
              name: t('team.remove'),
              danger: true,
              disabled: !canRename || saving,
              run: remove,
            },
          ]}
        />
        <button
          type="button"
          className="iconBtn"
          onClick={close}
          aria-label={t('common.close')}
          data-tip={t('common.close')}
        >
          <X />
        </button>
      </div>
      <div className="sideScroll">
        <button type="button" className="portrait" onClick={dress}>
          <span className="memberStage" data-s={status.state} style={stage(m)}>
            <Picture member={m} project={a} size={140} />
          </span>
          <span className="portraitChange">
            <Shirt />
            <span>{t('team.dress')}</span>
          </span>
        </button>
        <TeamApprovals project={a.id} member={m.id} />
        <h2>
          <EditText
            name="short"
            value={m.name}
            label={t('team.names')}
            max={40}
            needed
            disabled={!canRename}
            problem={(name) => (valid(name, others) ? undefined : t('team.invalid'))}
            save={(name) => update({ name })}
          />
        </h2>
        <EditText
          name="short memberRole"
          value={m.title}
          label={t('team.role')}
          placeholder={t('team.addRole')}
          max={64}
          save={(title) => update({ title })}
        />
        <div className="acts">
          <button type="button" className="btn" onClick={ask}>
            <MessageCircle />
            {t('team.ask')}
          </button>
          <button type="button" className={'btn' + (tasks.ready ? '' : ' primary')} onClick={run}>
            <Play />
            {t('team.run')}
          </button>
          {tasks.ready && (
            <button type="button" className="btn primary" onClick={give}>
              <ListPlus />
              {t('team.give')}
            </button>
          )}
        </div>
        <MemberWork {...{ ctx, m, tasks, sessions, unread }} open={openSession} />
        <Instructions m={m} update={update} />
        <div className="memberParts">
          {!loadsOnDemand(a) && <p className="need">{t('team.clientOnly')}</p>}
          <Kit {...props} kind="skills" />
          <Kit {...props} kind="servers" />
          <MemberMemory {...props} notes={notes} />
          <Works {...props} />
          <button type="button" className="memberLine" onClick={() => tell(true)}>
            <Eye />
            <span className="col">
              <b>{t('team.preview', { name: m.name })}</b>
              <small>{t('team.exact')}</small>
            </span>
            <ChevronRight />
          </button>
        </div>
      </div>
      {told && <Told ctx={ctx} m={m} close={() => tell(false)} />}
      {loss && (
        <Confirm
          title={t('team.loseTitle', { name: fmt.list(loss.names) })}
          action={t('common.remove')}
          forGood
          run={() => put(loss.edit)}
          close={() => risk(undefined)}
        >
          <p>{t('team.loseText', { name: m.name })}</p>
        </Confirm>
      )}
    </aside>
  )
}

/** That a change is saved, and the way back from it: from the last one, whether to the member or its notes. */
function State({
  ctx,
  m,
  notes: { last, request },
  saving,
  failed,
  saved,
  revision,
}: {
  ctx: Ctx
  m: TeamMember
  notes: Notes
  saving: boolean
  failed: boolean
  saved?: Saved
  revision: number
}) {
  const { t } = useI18n()
  // Most changes are saved before anybody could read that they are being saved.
  const slow = useSettled(String(saving), 400) && saving
  const noted: Saved | undefined =
    last && (last.revision === revision || saving)
      ? { later: false, undo: () => void request({ op: 'undo', token: last.token }) }
      : saved
  const [back, goBack] = useState(false)
  // A click on Undo right after writing means what was written, and that is still being saved then.
  useEffect(() => {
    if (!back || saving) return
    goBack(false)
    noted?.undo?.()
  }, [back, saving])
  const running = ctx.terminals.list.some(
    (x) => x.member === m.id && x.agent === ctx.a.id && !x.ended,
  )
  return (
    <div className="memberState" role="status">
      {slow ? (
        <small>{t('team.pending')}</small>
      ) : failed ? (
        <small data-tone="ask">{t('questions.failedSave')}</small>
      ) : (
        noted && (
          <>
            <Check />
            <small>{t(noted.later && running ? 'team.next' : 'team.changed')}</small>
            {noted.undo && (
              <button type="button" className="link" onClick={() => goBack(true)}>
                {t('team.undo')}
              </button>
            )}
          </>
        )
      )}
    </div>
  )
}

/** The client that a member works in, or the one of the project. */
export function Works({
  ctx,
  m,
  update,
}: {
  ctx: Ctx
  m: TeamMember
  update: (edit: Edit) => Promise<boolean>
}) {
  const { t } = useI18n()
  const any = t('team.any') + ' · ' + names[ctx.a.client]
  return (
    <Pick
      name="memberLine"
      label={t('team.works')}
      chosen={m.client ?? ''}
      choose={(client) => void update({ client: client || undefined })}
      items={[
        { id: '' as const, name: t('team.any'), about: names[ctx.a.client] },
        ...clientsHere(ctx.a, [m.client]).map((c) => ({
          ...{ id: c, name: names[c], mark: <Logo index={clients.indexOf(c)} /> },
          about: isHere(ctx.a, c) ? undefined : t('terminals.client_missing'),
        })),
      ]}
    >
      <SquareTerminal />
      <span className="col">
        <b>{t('team.works')}</b>
        <small>{m.client ? names[m.client] : any}</small>
      </span>
    </Pick>
  )
}
