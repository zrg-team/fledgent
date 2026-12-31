import type { Preset, Route } from '@fledgent/contracts'
import { CirclePlus, Plug, TriangleAlert } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { useInstallFor } from '../team/InstallFor'
import { useAdd } from './useAdd'

/** A project switch and a private grant are different operations, even for the same route. */
export function EnableServer({ ctx, r }: { ctx: Ctx; r: Route }) {
  const { t } = useI18n()
  const target = useInstallFor(ctx, 'servers', r.name, r.key)
  const enable = () => {
    if (target.disabled) return
    if (target.project) return ctx.send({ op: 'route', key: r.key, enabled: true })
    return target.install({ op: 'teamInstallServer', key: r.key, confirmed: !!r.projectFile })
  }
  return (
    <section className="enableServer">
      {target.field}
      {r.projectFile && !target.installed && (
        <div className="riskBox">
          <b>
            <TriangleAlert />
            {t('mcp.riskTitle')}
          </b>
          <p>{t('mcp.reviewFile', { file: r.projectFile })}</p>
        </div>
      )}
      {!target.installed && (
        <button
          className="btn primary"
          disabled={target.disabled || ctx.working}
          onClick={() => void enable()}
        >
          <Plug />
          {t(
            target.pending
              ? 'mcp.adding'
              : r.projectFile
                ? 'mcp.riskAccept'
                : r.used
                  ? 'mcp.share'
                  : 'mcp.turnOn',
          )}
        </button>
      )}
    </section>
  )
}

export function AddPreset({
  ctx,
  preset,
  added,
  compact,
}: {
  ctx: Ctx
  preset: Preset
  added: (id: string) => void
  compact?: boolean
}) {
  const { t } = useI18n()
  const add = useAdd(ctx, preset, added)
  return (
    <form
      className={compact ? 'enableServer' : 'installBar'}
      onSubmit={(e) => {
        e.preventDefault()
        void add.start()
      }}
    >
      {add.target.field}
      {!add.target.installed && (
        <>
          {add.asks && (
            <label>
              {t('mcp.folder')}
              <input
                required
                maxLength={512}
                placeholder={ctx.a.root}
                value={add.folder}
                onChange={(e) => add.setFolder(e.target.value)}
              />
            </label>
          )}
          {add.missing && <Notice kind="warn">{t('mcp.missingRunner', add.missing)}</Notice>}
          {add.error && <Notice kind="warn">{add.error}</Notice>}
          <small>{t('mcp.trustNote')}</small>
          <button className="btn primary" disabled={!!add.missing || add.pending || add.target.disabled}>
            <CirclePlus />
            {t(add.pending ? 'mcp.adding' : 'mcp.addOn')}
          </button>
        </>
      )}
    </form>
  )
}
