import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { MissingClient } from '../../components/ClientChoice'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { isSignedIn } from '../../services/api'
import { projectHost, type AppSetup } from '../../services/host'

/** Apps lead to the same full-page installer as Add project. */
export function useAppClient(ctx: Ctx, returnTo: AppSetup) {
  const { t } = useI18n()
  const host = projectHost
  const setup = host?.clientSetup
  const [signed, setSigned] = useState<boolean | undefined>(ctx.appClientReady || undefined)
  useEffect(() => {
    if (!host || !setup?.usesAccount || signed !== undefined) return
    let active = true
    void isSignedIn(host.setupClient)
      .catch(() => false)
      .then((value) => {
        if (active) setSigned(value)
      })
    return () => {
      active = false
    }
  }, [host, setup, signed])
  if (!host || !setup || signed || (setup.installed && !setup.usesAccount)) return null
  return (
    <MissingClient
      label={t('apps.worksWith')}
      checking={setup.installed && signed === undefined}
      signIn={setup.installed ? names[host.setupClient] : undefined}
      install={() => ctx.installClient(returnTo)}
    />
  )
}
