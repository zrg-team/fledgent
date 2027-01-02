import {
  type Client,
  maxTask,
  maxFiles,
  maxFileBytes,
  type Request,
  type RunOptions,
  loadsOnDemand,
  usesFreehand,
} from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { ChevronDown, ExternalLink, History, Play, RotateCcw, SlidersHorizontal } from 'lucide-react'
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
import { FolderRecovery } from '../projects/FolderGone'
import { ProfileRecovery } from './ProfileRecovery'
import { ChooseClient } from './ChooseClient'
import { editFirstTask, firstMessage, withHandoff } from './firstTask'
import { focusTerminal } from './focus'
import { roomFor } from './room'
import { RunFields, useRunOptions } from './RunFields'
import { SessionProject } from './SessionProject'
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
    /** They go along with the prompt, unless somebody takes them out. */
    files?: () => Promise<File[]>
    started?: (id: string, client: Client, memberName?: string) => void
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
    [expanded, expand] = useState(false),
    [busy, setBusy] = useState(false)
  const lock = useRef(false),
    field = useRef<HTMLTextAreaElement>(null),
    form = useId(),
    taskId = useId(),
    optionsId = useId(),
    attached = useAttachments(from.files)
  useEffect(() => {
    // Keep Project in view even when the keyboard is ready to type a task.
    field.current?.focus({ preventScroll: true })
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
  // A shortcut or task owner suggests a client until the project or agent changes.
  const suggested = a.id === from.id && chosen === undefined && from.client
  const client =
    picked ?? member?.client ?? (suggested && isHere(a, suggested) ? suggested : usualClient(a))
  const run = useRunOptions(a, client)
  const hasDefaults = !!(run.saved.model || run.saved.effort)
  const profile = a.profiles[client],
    state = startState(a, client),
    able = state === 'ready'
  function changeClient(next: Client) {
    if (next === client) return
    choose(next)
    setLast(false)
    run.reset()
  }
  function changeMember(id: string) {
    select(id)
    choose(undefined)
    setLast(false)
    run.reset()
  }
  const own: Ctx = {
    ...ctx,
    a,
    client,
    choose: changeClient,
    send: (r) => submit({ ...r, id: a.id, version: a.version } as Request),
  }
  const locked = !demo && needsVault(ctx.db, a),
    freehand = usesFreehand(a),
    waits = busy || run.invalid || attached.reading || choosing || missing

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
  const promptConflict =
    last &&
    !member &&
    run.choices?.promptAfterResume &&
    !!run.value.model &&
    !!(task || attached.files.length)
  const invalidTask = task.length > maxTask || (!!from.started && !task) || full || promptConflict
  const here = () =>
    start(async () => {
      const next = await terminal.start({
        agent: a.id,
        client,
        size: roomFor(),
        options: run.options,
        ...(task && { task }),
        ...((attached.files.length || file) && { files: await attached.sent(file) }),
        ...(member ? { member: member.id } : last ? { resume: 'last' } : {}),
      })
      handoff?.usedBy(next, client)
      await ctx.terminals.refresh()
      if (from.started) from.started(next, client, member?.name)
      else ctx.openTerminal(next)
    })
  const outside = () => start(() => own.send({ op: 'launch', client, options: run.options }))

  return (
    <Modal title={t('terminals.newSession')} close={close} busy={busy} name="startDialog">
      {children}
      <form
        id={form}
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (able && !locked && !waits && !invalidTask) void here()
        }}
      >
        <div className="formPair startContext">
          <SessionProject
            ctx={own}
            disabled={busy}
            choose={
              from.started
                ? undefined
                : (next) => {
                    // A handoff is private to its project. Keep the user's own text and files.
                    setDraft(withHandoff(draft, undefined, t))
                    setId(next)
                    changeMember('')
                  }
            }
          />
          <div className="formPart">
            <span className="formName">{t('terminals.sessionAgent')}</span>
            {choosing ? (
              <small role="status">{t('common.reading')}</small>
            ) : team.members.length || missing ? (
              <Pick
                key={a.id}
                label={t('terminals.sessionAgent')}
                items={who}
                align="right"
                search={{ placeholder: t('terminals.findAgent'), empty: t('common.filterNone') }}
                chosen={missing ? '?' : (member?.id ?? '')}
                choose={(id) => {
                  if (missing || id !== (member?.id ?? '')) changeMember(id)
                }}
                disabled={busy}
              />
            ) : (
              <div className="startMain">
                <AgentAvatar id={a.id} />
                {t('terminals.mainAgent')}
              </div>
            )}
          </div>
        </div>
        {missing && (
          <Notice kind="warn">
            {t(team.error ? 'terminals.teamUnavailable' : 'terminals.memberGone')}
          </Notice>
        )}
        {member && !loadsOnDemand(a) && <Notice kind="warn">{t('terminals.promptOnly')}</Notice>}
        <div className="formPart">
          <ChooseClient a={a} chosen={client} choose={changeClient} disabled={busy}>
            {run.choices && (
              <button
                type="button"
                className="startOptions"
                aria-expanded={expanded}
                aria-controls={expanded ? optionsId : undefined}
                data-changed={!!run.options || undefined}
                disabled={busy}
                onClick={() => {
                  // Like the compact Run menu, never hide an invalid model that blocks Start.
                  if (expanded && run.invalid) run.reset()
                  expand(!expanded)
                }}
              >
                <SlidersHorizontal />
                {t('terminals.runOptions')}
                <ChevronDown />
              </button>
            )}
          </ChooseClient>
          {able && profile.state !== 'ready' && (
            <small className="startProfile">
              {t(profile.state === 'stale' ? 'terminals.syncs' : 'terminals.installs')}{' '}
              <code>{profile.path}</code>
            </small>
          )}
          {state === 'folderGone' ? (
            <Notice kind="warn">
              {t('projects.folderGoneAt')} <code>{a.root}</code>
              <FolderRecovery key={a.id} ctx={own} />
            </Notice>
          ) : state === 'missing' ? (
            <Notice kind="warn">{t('terminals.notInPath', { client: names[client] })}</Notice>
          ) : state === 'modified' ? (
            <ProfileRecovery key={a.id + client} ctx={own} client={client} choose={changeClient} />
          ) : (
            !demo &&
            freehand &&
            a.freehand?.issue && <Notice kind="warn">{translateText(a.freehand.issue, t)}</Notice>
          )}
        </div>
        {run.choices && expanded && (
          <div id={optionsId} className="formPart startFields">
            <RunFields run={run} disabled={busy} />
            {run.options ? (
              <button type="button" className="link" disabled={busy} onClick={run.reset}>
                <RotateCcw />
                {t('terminals.resetRun')}
              </button>
            ) : hasDefaults ? (
              <small>{t('terminals.usingDefaults')}</small>
            ) : null}
          </div>
        )}
        <div className="formPart startTask">
          <div className="between wrap">
            <label className="startTaskLabel" htmlFor={taskId}>
              {from.source ? <span className="ftOrigin">{from.source}</span> : t('terminals.task')}
              <small>{showLength ? task.length + ' / ' + maxTask : t('terminals.optional')}</small>
            </label>
            {!from.started && !member && !missing && !choosing && (
              <Choices
                label={t('terminals.begin')}
                chosen={last}
                choose={setLast}
                items={[
                  { id: false, name: t('terminals.beginNew'), disabled: busy },
                  { id: true, name: t('terminals.beginLast'), icon: History, disabled: busy },
                ]}
              />
            )}
          </div>
          <div className="startComposer">
            <textarea
              id={taskId}
              ref={field}
              aria-label={from.source ? t('terminals.task') : undefined}
              rows={3}
              disabled={busy}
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
          {task.length > maxTask && <Notice kind="warn">{t('tasks.shortenPrompt')}</Notice>}
          {file && (
            <Notice kind={full ? 'warn' : ''}>
              {t('tasks.handoffAttachment')}
              {full &&
                ' ' + t('terminals.attachFull', { count: maxFiles, size: fmt.bytes(maxFileBytes) })}
            </Notice>
          )}
          {promptConflict && (
            <Notice kind="warn">{t('terminals.promptAfterResume', { client: names[client] })}</Notice>
          )}
        </div>
      </form>
      {/* These have buttons and a form of their own. */}
      {!from.started && !handoff && !member && !missing && !choosing && (
        <Others
          ctx={own}
          able={able && !busy && !locked && !run.invalid}
          outside={outside}
          fresh={!!(last || task || attached.files.length)}
          options={run.invalid ? undefined : run.options}
        />
      )}
      <div className="formEnd">
        <small>
          {freehand ? t('terminals.bash') : t('terminals.ownTools', { client: names[client] })}
        </small>
        <button type="button" className="btn ghost" disabled={busy} onClick={close}>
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
function Others({
  ctx,
  able,
  outside,
  fresh,
  options,
}: {
  ctx: Ctx
  able: boolean
  outside: () => void
  fresh: boolean
  options?: RunOptions
}) {
  const { t } = useI18n()
  const { a, client, cli } = ctx
  // Single-quote literal paths for POSIX shells and Windows PowerShell.
  const quote = (value: string) => "'" + value.replaceAll("'", cli.includes('\\') ? "''" : "'\\''") + "'"
  const flags = options
    ? ` --model=${quote(options.model ?? '')} --effort=${quote(options.effort ?? '')}`
    : ''
  const command = `node ${quote(cli)} run --root ${quote(a.root)} --agent ${a.id} --client ${client}${flags}`
  return (
    <More title={t('terminals.other')}>
      {fresh && <small>{t('terminals.otherFresh')}</small>}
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
