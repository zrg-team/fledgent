import { LocalSpec, presetSpec, type Preset, type Route } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { commandLine } from '../../lib/commands'
import { InstallMenu } from '../team/InstallMenu'
import { installForMember } from '../team/store'
import type { Item } from './items'

export type ServerChoice = { button: HTMLButtonElement; server: Route | Preset }

/** Repo commands require approval. A folder or a missing runner needs the setup form. */
export function quickServer(ctx: Ctx, { route, preset }: Item) {
  if (route) return route.enabled || route.issue || route.projectFile ? undefined : route
  if (!preset) return
  if ('command' in preset && (preset.folder || !ctx.a.freehand?.runners?.includes(preset.command)))
    return
  return preset
}

export function ServerMenu({
  ctx,
  choice,
  close,
  added,
}: {
  ctx: Ctx
  choice: ServerChoice
  close: () => void
  added: (id: string) => void
}) {
  const { t } = useI18n()
  const { button } = choice
  const server = 'key' in choice.server ? choice.server : presetSpec(choice.server)
  const command =
    'key' in server
      ? undefined
      : server.transport === 'http'
        ? server.url
        : commandLine([server.command, ...server.args])
  return (
    <InstallMenu
      ctx={ctx}
      at={{ current: button }}
      kind="servers"
      name={server.name}
      routeKey={'key' in server ? server.key : undefined}
      close={close}
      note={
        command && (
          <>
            <code>{command}</code> {t('mcp.trustNote')}
          </>
        )
      }
      install={async (member) => {
        if (!('key' in server) && !LocalSpec.safeParse(server).success) return false
        if (member) {
          await installForMember(ctx.a.id, member.id, server.name, {
            op: 'teamInstallServer',
            ...('key' in server ? { key: server.key } : { spec: server }),
          })
          return true
        }
        if ('key' in server) return ctx.send({ op: 'route', key: server.key, enabled: true })
        const saved = await ctx.send({ op: 'saveMcp', spec: server, enable: true })
        if (saved) added(server.name)
        return saved
      }}
    />
  )
}
