import type { Route } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { callCommand, toolsCommand } from '../../lib/commands'
import { meta, presetOfRoute } from '../../lib/servers'
import { Command } from './Command'

/** The lines to copy: what to run once, a first call and the command that lists the tools. */
export function ServerCommands({ ctx, r }: { ctx: Ctx; r: Route }) {
  const { t } = useI18n()
  const listed = presetOfRoute(r),
    known = meta(r),
    setup = listed && 'setup' in listed ? listed.setup : undefined,
    first = listed && 'first' in listed ? listed.first : undefined
  const fill = (v: unknown) => (typeof v === 'string' ? v.replaceAll('{root}', ctx.a.root) : v)
  return (
    <>
      {setup && <Command ctx={ctx} label={t('mcp.setup')} text={setup} />}
      {first && (
        <Command
          ctx={ctx}
          label={t('mcp.firstCall')}
          text={callCommand(
            r.name,
            first.tool,
            Object.fromEntries(Object.entries(first.args).map(([k, v]) => [k, fill(v)])),
          )}
        />
      )}
      {known ? (
        <Command
          ctx={ctx}
          label={t('mcp.example')}
          text={callCommand(r.name, known.tool, known.example)}
        />
      ) : (
        <Command ctx={ctx} label={t('mcp.listCommand')} text={toolsCommand(r.name)} />
      )}
    </>
  )
}
