import type { Client } from '@fledgent/contracts'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { ClientPicker } from '../../components/ClientPicker'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { defaultClients, preferred } from '../../lib/here'
import { RunFields, useRunOptions } from '../terminals/RunFields'

/** Each client in a project can use its own model and effort. */
export function RunDefaults({ ctx }: { ctx: Ctx }) {
  const { a, send } = ctx
  const { t } = useI18n()
  const [picked, choose] = useState<Client>()
  const list = defaultClients(a)
  const current = preferred(list, a.client) ?? a.client
  const client = picked && list.includes(picked) ? picked : current
  const makeDefault = client !== a.client
  const run = useRunOptions(a, client)
  const [busy, wait] = useState(false)
  const canSave = !busy && !run.invalid && (makeDefault || !!run.options)
  if (!list.length) return null
  async function save() {
    if (!canSave) return
    wait(true)
    try {
      if (await send({ op: 'runDefaults', client, makeDefault, options: run.value })) {
        choose(undefined)
        run.reset()
      }
    } finally {
      wait(false)
    }
  }
  return (
    <section className="card pad runDefaults">
      <h2>{t('terminals.runDefaults')}</h2>
      <p>
        {current === a.client
          ? t('terminals.defaultsHint')
          : t('terminals.defaultsFallback', { saved: names[a.client], fallback: names[current] })}
      </p>
      <div className="between">
        <div className="formPart">
          <span className="formName">{t('agents.defaultClient')}</span>
          {list.length > 1 ? (
            <ClientPicker
              label={t('agents.defaultClient')}
              list={list}
              client={client}
              choose={(next) => choose(next === current ? undefined : next)}
              disabled={busy}
            />
          ) : (
            <b>{names[client]}</b>
          )}
        </div>
        <button type="button" className="btn primary" disabled={!canSave} onClick={save}>
          {t('common.save')}
        </button>
      </div>
      <RunFields run={run} disabled={busy} />
    </section>
  )
}
