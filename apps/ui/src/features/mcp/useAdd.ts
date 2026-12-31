import { LocalSpec, presetSpec, type Preset } from '@fledgent/contracts'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { useInstallFor } from '../team/InstallFor'

const products = { npx: 'Node.js', uvx: 'uv' }

/** Adds a server from another project and turns it on, after the user has seen what it starts. */
export function useAdd(ctx: Ctx, p: Preset, done: (id: string) => void) {
  const { t } = useI18n()
  const target = useInstallFor(ctx, 'servers', p.id)
  const [folder, setFolder] = useState(''),
    [error, warn] = useState(''),
    [pending, wait] = useState(false)
  const local = 'command' in p ? p : undefined,
    asks = !!local?.folder,
    missing =
      local && !ctx.a.freehand?.runners?.includes(local.command)
        ? { runner: local.command, product: products[local.command] }
        : undefined
  async function start() {
    if (pending || target.disabled || missing) return
    // A relative path would depend on where the server is started.
    if (asks && !/^(\/|[a-z]:[\\/])/i.test(folder.trim())) return warn(t('mcp.folderInvalid'))
    const spec = LocalSpec.safeParse(presetSpec(p, folder.trim()))
    if (!spec.success) return warn(t('mcp.folderInvalid'))
    warn('')
    if (!target.project) {
      await target.install({ op: 'teamInstallServer', spec: spec.data })
      return
    }
    wait(true)
    const saved = await ctx.send({ op: 'saveMcp', spec: spec.data, enable: true })
    wait(false)
    if (saved) done(p.id)
    else warn(t('mcp.addFailed'))
  }
  return { asks, folder, setFolder, error, pending: pending || target.pending, missing, start, target }
}
