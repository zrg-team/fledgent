import { type Client, clients, maxTask, type Request, usesFreehand } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { ExternalLink, Play } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Choices } from '../../components/Choices'
import { CopyLine } from '../../components/CopyLine'
import { Modal } from '../../components/Modal'
import { More } from '../../components/More'
import { Notice } from '../../components/Notice'
import { Prompt } from '../../components/Prompt'
import { useI18n } from '../../i18n/I18nProvider'
import { needsVault } from '../../lib/agent'
import { names } from '../../lib/clients'
import { keyName } from '../../lib/keys'
import { demo, terminal } from '../../services/api'
import { VaultButton } from '../vault/VaultButton'
import { AttachFiles } from './AttachFiles'
import { ChooseClient, stateOf } from './ChooseClient'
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
    prompt?: string
    source?: string
    started?: (id: string, client: Client) => void
  }
  submit: (r: Request) => Promise<boolean>
  close: () => void
  /** What went wrong. */
  children: ReactNode
}) {
  const { t } = useI18n()
  const { agents } = ctx.db
  const [id, setId] = useState(from.id ?? ctx.a.id),
    [picked, choose] = useState(from.client),
    [task, setTask] = useState(from.prompt ?? ''),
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
  // Without a wish it is the client that is here and that this agent has a profile for.
  const client = picked ?? [a.client, ...clients].find((c) => stateOf(a, c) === 'ready') ?? a.client
  const profile = a.profiles[client],
    state = stateOf(a, client),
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
    waits = busy || attached.reading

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
  const tooLong = task.trim().length > maxTask || (!!from.started && !task.trim())
  const here = () =>
    start(async () => {
      const next = await terminal.start({
        agent: a.id,
        client,
        size: roomFor(),
        ...(task.trim() && { task: task.trim() }),
        ...(attached.files.length && { files: attached.sent() }),
        ...(last && { resume: 'last' }),
      })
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
          if (able && !locked && !waits && !tooLong) void here()
        }}
      >
        <div className="formPart">
          {from.source && <p className="ftOrigin">{from.source}</p>}
          <label>
            <span className="between">
              {t('terminals.task')}{' '}
              <small>{from.started ? task.length + ' / ' + maxTask : t('terminals.optional')}</small>
            </span>
            <textarea
              ref={field}
              rows={from.started ? 8 : 3}
              maxLength={from.started ? undefined : maxTask}
              value={task}
              placeholder={t('terminals.taskHint')}
              onChange={(e) => setTask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }}
            />
          </label>
          {from.started && task.trim().length > maxTask && (
            <Notice kind="warn">{t('tasks.shortenPrompt')}</Notice>
          )}
          <AttachFiles attached={attached} done={() => field.current?.focus()} />
        </div>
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
                <select value={a.id} onChange={(e) => setId(e.target.value)}>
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
                  { id: true, name: t('terminals.beginLast') },
                ]}
              />
            </div>
          </div>
        )}
      </form>
      {/* These have buttons and a form of their own. */}
      {!from.started && <Others ctx={own} able={able && !busy && !locked} outside={outside} />}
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
          <VaultButton ctx={own} launch={tooLong ? undefined : here} />
        ) : (
          <button className="btn primary" form={form} disabled={!able || waits || tooLong}>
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
