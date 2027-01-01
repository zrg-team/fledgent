import type { Client, RunOptions } from '@fledgent/contracts'
import { useRef } from 'react'
import type { Ctx } from '../../app/context'
import { ClientLogo } from '../../components/ClientLogo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { clientsHere, defaultClients, usualClient } from '../../lib/here'
import { RunFields, useRunOptions } from '../terminals/RunFields'

type Save = (client: Client, options: RunOptions, makeDefault?: boolean) => Promise<boolean>

/** Each client has a line with its own model and effort. One of them starts new sessions. */
export function RunDefaults({ ctx }: { ctx: Ctx }) {
  const { a } = ctx
  const { t } = useI18n()
  const last = useRef<Promise<unknown>>(Promise.resolve())
  const latest = useRef(ctx.send)
  latest.current = ctx.send
  const list = clientsHere(a)
  const usual = usualClient(a)
  // The only one there is needs no choice, unless another one is still saved.
  const asks = list.length > 1 || usual !== a.client
  /** Two quick changes follow each other, because the app takes one request at a time. */
  const save: Save = (client, options, makeDefault) => {
    const next = last.current.then(() =>
      latest.current({ op: 'runDefaults', client, options, makeDefault }),
    )
    last.current = next.catch(() => {})
    return next
  }
  if (!list.length) return null
  return (
    <section className="card pad runDefaults">
      <h2>{t('terminals.runDefaults')}</h2>
      <p>
        {usual === a.client
          ? t('terminals.defaultsHint')
          : t('terminals.defaultsFallback', { saved: names[a.client], fallback: names[usual] })}
      </p>
      <div className="runTable">
        <div className="runRow runHead" aria-hidden>
          <span>{t(asks ? 'agents.defaultClient' : 'common.client')}</span>
          <span>{t('common.model')}</span>
          <span>{t('terminals.effort')}</span>
        </div>
        <div {...(asks && { role: 'radiogroup', 'aria-label': t('agents.defaultClient') })}>
          {list.map((c) => (
            <Row key={c} ctx={ctx} client={c} asks={asks} save={save} />
          ))}
        </div>
      </div>
    </section>
  )
}

function Row({ ctx, client, asks, save }: { ctx: Ctx; client: Client; asks: boolean; save: Save }) {
  const { a } = ctx
  const { t } = useI18n()
  const run = useRunOptions(a, client)
  const edits = useRef(0)
  const chosen = a.client === client
  const ready = defaultClients(a).includes(client)
  const value = run.invalid ? run.saved : run.value
  /** What was chosen stays on the screen until it is saved, or until saving has failed. */
  async function keep(options: RunOptions) {
    const edit = ++edits.current
    await save(client, options)
    if (edit === edits.current) run.reset()
  }
  const name = (
    <span className="runClient">
      <ClientLogo c={client} />
      {!ready && <small>{t(`common.state_${a.profiles[client].state}`)}</small>}
    </span>
  )
  return (
    <div className="runRow" role="group" aria-label={names[client]}>
      {asks ? (
        <label className="runPick">
          <input
            type="radio"
            name="defaultClient"
            checked={chosen}
            disabled={!ready && !chosen}
            onChange={() => void save(client, value, true)}
          />
          {name}
        </label>
      ) : (
        name
      )}
      <RunFields run={run} keep={keep} />
    </div>
  )
}
