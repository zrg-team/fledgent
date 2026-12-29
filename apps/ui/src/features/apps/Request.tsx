import { clients, type AppId, type Client, type View } from '@fledgent/contracts'
import { Check, Play } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { VaultButton } from '../vault/VaultButton'
import { useI18n } from '../../i18n/I18nProvider'
import { needsVault } from '../../lib/agent'
import { names } from '../../lib/clients'
import { demo } from '../../services/api'
import { stateOf } from '../terminals/ChooseClient'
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
  const able = clients.filter((c) => stateOf(a, c) === 'ready')
  const [picked, choose] = useState<Client>()
  const client = picked ?? [first, a.client, ...able].find((c) => c && able.includes(c))
  // Without a client that can start, the button says what is in the way.
  const obstacle = a.folderGone
    ? 'projects.folderGone'
    : clients.some((c) => stateOf(a, c) === 'modified')
      ? 'terminals.client_modified'
      : 'common.cliMissing'
  const locked = !demo && needsVault(ctx.db, a)
  const run = async () => {
    if (client) await start(a, client, task)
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
      <div className="between">
        {able.length > 1 && (
          <select
            aria-label={t('apps.worksWith')}
            value={client}
            onChange={(e) => choose(e.target.value as Client)}
          >
            {able.map((c) => (
              <option key={c} value={c}>
                {names[c]}
              </option>
            ))}
          </select>
        )}
        {locked && client ? (
          <VaultButton ctx={{ ...ctx, a, client }} launch={run} />
        ) : (
          <button className="btn primary" disabled={!client || busy || !task.trim()}>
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
