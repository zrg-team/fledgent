import type { AppId, Client, View } from '@fledgent/contracts'
import { Check, Play } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { ClientPicker } from '../../components/ClientPicker'
import { VaultButton } from '../vault/VaultButton'
import { useI18n } from '../../i18n/I18nProvider'
import { needsVault } from '../../lib/agent'
import { names } from '../../lib/clients'
import { clientsHere, preferred, startable, startState } from '../../lib/here'
import { demo } from '../../services/api'
import { RunFields, useRunOptions } from '../terminals/RunFields'
import { useStart } from './useStart'

/** The first request for an app with a few examples, and the button that starts the agent with it. */
export function Request({
  ctx,
  a,
  app,
  task,
  write,
  client: first,
}: {
  ctx: Ctx
  a: View
  /** Absent when this version of Fledgent has no such app, and so no examples. */
  app?: AppId
  task: string
  write: (task: string) => void
  /** The client that the app was set up for. */
  client?: Client
}) {
  const { t } = useI18n()
  const { busy, start } = useStart(ctx)
  const able = startable(a)
  const [picked, choose] = useState<Client>()
  const client = preferred(able, picked, first, a.client)
  const selection = useRunOptions(a, client ?? a.client)
  // Without a client that can start, the button says what is in the way.
  const obstacle = a.folderGone
    ? 'projects.folderGone'
    : clientsHere(a).some((c) => startState(a, c) === 'modified')
      ? 'terminals.client_modified'
      : 'common.cliMissing'
  const locked = !demo && needsVault(ctx.db, a)
  const run = async () => {
    if (client && !selection.invalid) await start(a, client, task, selection.options)
  }
  return (
    <form
      className="firstRequest"
      onSubmit={(e) => {
        e.preventDefault()
        if (!locked) void run()
      }}
    >
      <label>
        {t('apps.request')}
        <textarea
          rows={3}
          maxLength={8000}
          value={task}
          placeholder={t('apps.requestHint')}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return
            e.preventDefault()
            e.currentTarget.form?.requestSubmit()
          }}
        />
      </label>
      {app && <Tries id={app} task={task} choose={write} />}
      {client && <RunFields run={selection} disabled={busy} />}
      <div className="between">
        <ClientPicker label={t('apps.worksWith')} list={able} client={client} choose={choose} />
        {locked && client ? (
          <VaultButton ctx={{ ...ctx, a, client }} launch={selection.invalid ? undefined : run} />
        ) : (
          <button
            className="btn primary"
            disabled={!client || busy || selection.invalid || !task.trim()}
          >
            <Play />
            {!client
              ? t(obstacle)
              : demo
                ? t('apps.startSample')
                : able.length > 1
                  ? t('apps.startNow')
                  : t('apps.start', { client: names[client] })}
          </button>
        )}
      </div>
    </form>
  )
}

/** Example requests of an app. A click takes one over. */
export function Tries({
  id,
  task,
  choose,
  framed = false,
}: {
  id: AppId
  task: string
  choose: (task: string) => void
  /** They stand alone on a page. */
  framed?: boolean
}) {
  const { t } = useI18n()
  return (
    <div className={framed ? 'appTries rowList' : 'appTries'}>
      {(['try1', 'try2', 'try3'] as const).map((part) => {
        const text = t(`appText.${id}_${part}`)
        return (
          <button key={part} type="button" aria-pressed={task === text} onClick={() => choose(text)}>
            <q>{text}</q>
            {task === text && <Check />}
          </button>
        )
      })}
    </div>
  )
}
