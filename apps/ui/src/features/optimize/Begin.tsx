import { maxTask } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { History, Play, RotateCw } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { ProfileRecovery } from '../terminals/ProfileRecovery'
import { FolderRecovery } from '../projects/FolderGone'
import { RunFields, useRunOptions } from '../terminals/RunFields'
import { nameOf } from '../terminals/model'
import { VaultButton } from '../vault/VaultButton'
import { requests } from './requests'
import type { Optimize } from './useOptimize'

/** Before there is a terminal: the user picks a request or writes one. Nothing starts before that. */
export function Begin({ ctx, now }: { ctx: Ctx; now: Optimize }) {
  const { t } = useI18n()
  const { a } = ctx
  const { client, state, locked, starting, problem, draft, write, before } = now
  const field = useRef<HTMLTextAreaElement>(null)
  const run = useRunOptions(a, client)
  const able = state === 'ready' && !run.invalid,
    empty = !draft.trim()
  // What it can be asked for stays in view.
  useEffect(() => field.current?.focus({ preventScroll: true }), [])
  if (starting)
    return (
      <p className="optimizeStarting" role="status">
        <RotateCw className="turning" />
        {t('optimize.starting', { client: names[client] })}
      </p>
    )
  function choose(task: string) {
    if (!locked) return void now.start(task, run.options)
    // The passcode comes first, so the request waits in the field.
    write(task)
    field.current?.focus()
  }
  return (
    <div className="optimizeBegin">
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      {state === 'folderGone' ? (
        <Notice kind="warn">
          {t('projects.folderGoneAt')} <code>{a.root}</code>
          <FolderRecovery key={a.id} ctx={ctx} />
        </Notice>
      ) : state === 'missing' ? (
        <Notice kind="warn">{t('terminals.notInPath', { client: names[client] })}</Notice>
      ) : (
        state === 'modified' && (
          <ProfileRecovery key={a.id + client} ctx={ctx} client={client} choose={now.choose} />
        )
      )}
      <RunFields run={run} />
      <h3>{t('optimize.ask')}</h3>
      <ul className="rowList optimizeRequests">
        {requests.map(({ id, Icon }) => {
          const task = t(`optimize.task_${id}`)
          return (
            <li key={id}>
              <button title={task} disabled={!able} onClick={() => choose(task)}>
                <span className="tile">
                  <Icon />
                </span>
                <span>
                  <b>{t(`optimize.do_${id}`)}</b>
                  <small>{t(`optimize.about_${id}`)}</small>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (able && !locked && !empty) void now.start(draft, run.options)
        }}
      >
        <label>
          {t('optimize.own')}
          <textarea
            ref={field}
            rows={3}
            maxLength={maxTask}
            value={draft}
            placeholder={t('optimize.ownHint')}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }}
          />
        </label>
        {/* The window for the passcode has a form of its own, so it is not inside this one. */}
        {!(locked && able && !empty) && (
          <button className="btn primary" disabled={!able || empty}>
            <Play />
            {t('optimize.start', { client: names[client] })}
          </button>
        )}
      </form>
      {locked && able && !empty && (
        <VaultButton ctx={ctx} launch={() => now.start(draft, run.options)} />
      )}
      <small>{t('optimize.plan', { client: names[client] })}</small>
      {before && (
        <button className="link" onClick={now.back}>
          <History />
          <span className="cut">{t('optimize.before', { name: nameOf(before) })}</span>
        </button>
      )}
    </div>
  )
}
