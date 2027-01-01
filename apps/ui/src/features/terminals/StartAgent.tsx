import {
  type Client,
  maxTask,
  maxFiles,
  maxFileBytes,
  type Request,
  loadsOnDemand,
  usesFreehand,
} from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { ExternalLink, Play } from 'lucide-react'
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Choices } from '../../components/Choices'
import { CopyLine } from '../../components/CopyLine'
import { Modal } from '../../components/Modal'
import { More } from '../../components/More'
import { Notice } from '../../components/Notice'
import { Pick } from '../../components/Pick'
import { Prompt } from '../../components/Prompt'
import { useI18n } from '../../i18n/I18nProvider'
import { needsVault } from '../../lib/agent'
import { names } from '../../lib/clients'
import { isHere, startState, usualClient } from '../../lib/here'
import { keyName } from '../../lib/keys'
import { demo, terminal } from '../../services/api'
import { AgentAvatar } from '../agents/AgentAvatars'
import { SelectHandoff, type Selection } from '../tasks/SelectHandoff'
import { MemberIcon } from '../team/MemberIcon'
import { useTeam } from '../team/store'
import { assignedMember } from './assignment'
import { VaultButton } from '../vault/VaultButton'
import { AttachFiles } from './AttachFiles'
import { ChooseClient } from './ChooseClient'
import { editFirstTask, firstMessage, withHandoff } from './firstTask'
import { focusTerminal } from './focus'
import { roomFor } from './room'
import { useAttachments } from './useAttachments'

/** Starts an agent in the app: the project, its client, and what to do first. */
export function StartAgent({
  ctx,
  from,
  submit,
  close,
  children,
}: {
  ctx: Ctx
  /** What is known already from the place where the user clicked. */
  from: {
    id?: string
    client?: Client
    member?: string
    owners?: string[]
    prompt?: string
    task?: string
    handoff?: Selection
    source?: string
    started?: (id: string, client: Client) => void
  }
  submit: (r: Request) => Promise<boolean>
  close: () => void
  /** What went wrong. */
  children: ReactNode
}) {
  const { t, fmt } = useI18n()
  const { agents } = ctx.db
  const [id, setId] = useState(from.id ?? ctx.a.id),
    [picked, choose] = useState<Client>(),
    [chosen, select] = useState(from.member),
    [draft, setDraft] = useState(() => withHandoff({ text: from.prompt ?? '' }, from.handoff, t)),
    [last, setLast] = useState(false),
    [busy, setBusy] = useState(false)
  const lock = useRef(false),
    field = useRef<HTMLTextAreaElement>(null),
    form = useId(),
    attached = useAttachments()
  useEffect(() => {
    // An open dialog puts the keyboard on its first button.
    field.current?.focus()
    return focusTerminal
  }, [])
  const a = agents.find((x) => x.id === id) ?? ctx.a
  const team = useTeam(a.id)
  // Choosing Main ('') overrides the assigned member, even on a task with several owners.
  const member =
    chosen === undefined
      ? assignedMember(from.owners ?? [], team.members)
      : team.members.find((m) => m.id === chosen)
  const requested = !!chosen || (chosen === undefined && !!from.owners?.length)
  const choosing = requested && !team.loaded && !team.error
  const missing = requested && !choosing && (!!team.error || (!!chosen && !member))
  const who = useMemo(
    () => [
      {
        id: '',
        name: t('terminals.mainAgent'),
        about: t('terminals.projectDefault'),
        mark: <AgentAvatar id={a.id} />,
      },
      ...team.members.map((m) => ({
        id: m.id,
        name: m.name,
        about: m.title || t('team.member'),
        mark: <MemberIcon member={m} project={a} size={22} />,
      })),
    ],
    [a, team.members, t],
  )
  // A preference on the member wins over a co-owner client. The user may change it for this run.
  const client =
    picked ??
    member?.client ??
    (from.client && isHere(a, from.client) ? from.client : usualClient(a))
  const profile = a.profiles[client],
    state = startState(a, client),
    able = state === 'ready'
  const own: Ctx = {
    ...ctx,
    a,
    client,
    choose,
    send: (r) => submit({ ...r, id: a.id, version: a.version } as Request),
  }
  const locked = !demo && needsVault(ctx.db, a),
    freehand = usesFreehand(a),
    waits = busy || attached.reading || choosing || missing

  /** The profile is saved first, because the client reads it when it starts. */
  const prepare = async () => profile.state === 'ready' || (await own.send({ op: 'install', client }))
  async function start(open: () => Promise<unknown>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    try {
      if ((await prepare()) && (await open()) !== false) close()
    } catch (e) {
      ctx.fail(e)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const { task, file } = useMemo(() => firstMessage(draft, t), [draft, t])
  const handoff = draft.handoff?.selection
  const showLength = !!from.started || !!handoff || draft.text.length > maxTask
  const full = !!file && !attached.fits(file.size)
  const invalidTask = task.length > maxTask || (!!from.started && !task) || full
  const here = () =>
    start(async () => {
      const next = await terminal.start({
        agent: a.id,
        client,
        size: roomFor(),
        ...(task && { task }),
        ...((attached.files.length || file) && { files: await attached.sent(file) }),
        ...(member ? { member: member.id } : last ? { resume: 'last' } : {}),
      })
      handoff?.usedBy(next, client)
      await ctx.terminals.refresh()
      if (from.started) from.started(next, client)
      else ctx.openTerminal(next)
    })
  const outside = () => start(() => own.send({ op: 'launch', client }))

  return (
    <Modal title={t('terminals.newSession')} close={close} name="startDialog">
      {children}
      <form
        id={form}
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (able && !locked && !waits && !invalidTask) void here()
        }}
      >
        <div className="formPart">
          {from.source && <p className="ftOrigin">{from.source}</p>}
          <label>
            <span className="between">
              {t('terminals.task')}{' '}
              <small>{showLength ? task.length + ' / ' + maxTask : t('terminals.optional')}</small>
            </span>
            <textarea
              key={a.id}
              ref={field}
              rows={from.started || handoff ? 8 : 3}
              maxLength={showLength ? undefined : maxTask}
              value={draft.text}
              placeholder={t('terminals.taskHint')}
              onChange={(e) => setDraft(editFirstTask(draft, e.target.value))}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }}
            />
          </label>
          {task.length > maxTask && <Notice kind="warn">{t('tasks.shortenPrompt')}</Notice>}
          {file && (
            <Notice kind={full ? 'warn' : ''}>
              {t('tasks.handoffAttachment')}
              {full &&
                ' ' + t('terminals.attachFull', { count: maxFiles, size: fmt.bytes(maxFileBytes) })}
            </Notice>
          )}
          <AttachFiles attached={attached} done={() => field.current?.focus()}>
            <SelectHandoff
              key={a.id}
              ctx={own}
              task={from.task}
              value={handoff}
              disabled={busy}
              choose={(next) => {
                const updated = withHandoff(draft, next, t)
                setDraft(updated)
                const at = updated.handoff?.start ?? updated.text.length
                // The underlying form is inert until the picker has closed.
                requestAnimationFrame(() => {
                  field.current?.focus()
                  field.current?.setSelectionRange(at, at)
                })
              }}
            />
          </AttachFiles>
        </div>
        {choosing ? (
          <small role="status">{t('common.reading')}</small>
        ) : (
          (team.members.length > 0 || missing) && (
            <div className="formPart">
              <span className="formName">{t('terminals.who')}</span>
              <Pick
                label={t('terminals.who')}
                items={who}
                chosen={missing ? '?' : (member?.id ?? '')}
                choose={(id) => {
                  select(id)
                  choose(undefined)
                  setLast(false)
                }}
              />
              {missing && (
                <Notice kind="warn">
                  {t(team.error ? 'terminals.teamUnavailable' : 'terminals.memberGone')}
                </Notice>
              )}
              {member && !loadsOnDemand(a) && <Notice kind="warn">{t('terminals.promptOnly')}</Notice>}
            </div>
          )
        )}
        <div className="formPart">
          <span className="formName">{t('common.client')}</span>
          <ChooseClient a={a} chosen={client} choose={choose} />
          {state === 'folderGone' ? (
            <Notice kind="warn">
              {t('projects.folderGoneAt')} <code>{a.root}</code>
            </Notice>
          ) : state === 'missing' ? (
            <Notice kind="warn">{t('terminals.notInPath', { client: names[client] })}</Notice>
          ) : state === 'modified' ? (
            <Notice kind="warn">
              {t('terminals.modified')} <code>{profile.path}</code>
            </Notice>
          ) : (
            !demo &&
            freehand &&
            a.freehand?.issue && <Notice kind="warn">{translateText(a.freehand.issue, t)}</Notice>
          )}
        </div>
        {!from.started && (
          <div className="formPair">
            {agents.length > 1 && (
              <label>
                {t('terminals.project')}
                <select
                  value={a.id}
                  disabled={busy}
                  onChange={(e) => {
                    setDraft(withHandoff(draft, undefined, t))
                    setId(e.target.value)
                    select('')
                    choose(undefined)
                    setLast(false)
                  }}
                >
                  {agents.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="formPart">
              <span className="formName">{t('terminals.begin')}</span>
              <Choices
                label={t('terminals.begin')}
                chosen={last}
                choose={setLast}
                items={[
                  { id: false, name: t('terminals.beginNew') },
                  { id: true, name: t('terminals.beginLast'), disabled: !!member || missing },
                ]}
              />
            </div>
          </div>
        )}
      </form>
      {/* These have buttons and a form of their own. */}
      {!from.started && !handoff && !member && !missing && !choosing && (
        <Others ctx={own} able={able && !busy && !locked} outside={outside} />
      )}
      <div className="formEnd">
        <small>
          {able && profile.state !== 'ready' && (
            <>
              {t(profile.state === 'stale' ? 'terminals.syncs' : 'terminals.installs')}{' '}
              <code>{profile.path}</code>
              <br />
            </>
          )}
          {freehand ? t('terminals.bash') : t('terminals.ownTools', { client: names[client] })}
        </small>
        <button type="button" className="btn ghost" onClick={close}>
          {t('common.cancel')}
        </button>
        {locked && able ? (
          <VaultButton ctx={own} launch={invalidTask || waits ? undefined : here} />
        ) : (
          <button className="btn primary" form={form} disabled={!able || waits || invalidTask}>
            <Play />
            {t(busy ? 'terminals.starting' : 'terminals.start')}
            {!busy && <kbd>{keyName('↵')}</kbd>}
          </button>
        )}
      </div>
    </Modal>
  )
}

/** For those who prefer their own terminal. */
function Others({ ctx, able, outside }: { ctx: Ctx; able: boolean; outside: () => void }) {
  const { t } = useI18n()
  const { a, client, cli } = ctx
  // Single-quote literal paths for POSIX shells and Windows PowerShell.
  const quote = (value: string) => "'" + value.replaceAll("'", cli.includes('\\') ? "''" : "'\\''") + "'"
  const command = `node ${quote(cli)} run --root ${quote(a.root)} --agent ${a.id} --client ${client}`
  return (
    <More title={t('terminals.other')}>
      <button type="button" className="btn" disabled={!able} onClick={outside}>
        <ExternalLink />
        {t('terminals.otherWindow')}
      </button>
      <span className="formName">{t('terminals.command')}</span>
      <CopyLine text={command} copy={ctx.copy} />
      <span className="formName">{t('terminals.folder')}</span>
      <CopyLine text={a.root} copy={ctx.copy} />
      <span className="formName">{t('terminals.instructions')}</span>
      <Prompt ctx={ctx} />
    </More>
  )
}
