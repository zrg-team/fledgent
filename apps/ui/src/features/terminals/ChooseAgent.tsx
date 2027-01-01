import { LogIn } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import { RunFields, useRunOptions } from './RunFields'

/** The folder of some sessions holds several projects, so the user says which agent goes on. */
export function ChooseAgent({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { choosing: x, stopChoosing, bring, moving } = ctx.outside
  const [agent, choose] = useState(ctx.a?.id)
  const run = useRunOptions(ctx.db.agents.find((a) => a.id === agent), x?.client ?? ctx.client, x?.key)
  if (!x) return null
  return (
    <Modal title={t('terminals.whichAgent')} close={stopChoosing}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!run.invalid) void bring(x, { agent, options: run.options })
        }}
      >
        <p>{t('terminals.whichAgentBody', { folder: x.dir ?? '' })}</p>
        <label>
          {t('terminals.project')}
          <select value={agent} onChange={(e) => choose(e.target.value)}>
            {ctx.db.agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <RunFields run={run} />
        <div className="formEnd">
          <button type="button" className="btn ghost" onClick={stopChoosing}>
            {t('common.cancel')}
          </button>
          <button className="btn primary" disabled={!agent || moving.size > 0 || run.invalid}>
            <LogIn />
            {t('terminals.goOnHere')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
