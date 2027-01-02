import { clientFacts, type MemoryKeeper } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { useState } from 'react'
import type { AppCtx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'

/** Turns on the memory that a client itself has, or says how. */
export function KeeperSwitch({ ctx, keeper: k }: { ctx: AppCtx; keeper: MemoryKeeper }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false),
    [problem, setProblem] = useState<Text>('')
  const { memory } = clientFacts[k.client],
    name = { client: names[k.client] }
  async function flip() {
    setBusy(true)
    setProblem('')
    await ctx
      .remember({ op: 'memorySwitch', client: k.client, on: !k.on })
      .catch((e) => setProblem(toText(e)))
    setBusy(false)
  }
  return (
    <>
      {memory.command && !k.on && (
        <Notice kind="warn">{t('memory.turnOn', { command: memory.command, ...name })}</Notice>
      )}
      {memory.switches && (
        <label className="keepLine" data-client={k.client}>
          <span>
            <b>{t('memory.switch', name)}</b>
            <small>{t('memory.switchAbout', name)}</small>
          </span>
          <Toggle on={k.on} disabled={busy} label={t('memory.switch', name)} flip={() => void flip()} />
        </label>
      )}
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
    </>
  )
}
