import { Blocks, Plus } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Fact, PageBar } from '../../components/PageBar'
import { ToolButton } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { useMachine } from '../../lib/useMachine'
import { tokensOf } from './model'
import { useAppClient } from './useAppClient'
import { UsedApp } from './UsedApp'

/** The apps of one agent: ask for a result, see whether everything is in place, change them. */
export function AgentApps({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { machine, looking, look } = useMachine()
  const [opened, open] = useState<string>()
  const login = useAppClient(ctx, { agent: ctx.a.id })
  const uses = ctx.a.policy.apps ?? []
  const tokens = uses.reduce((n, use) => n + tokensOf(use.brief), 0)
  return (
    <div className="page">
      {!!uses.length && (
        <PageBar
          facts={
            <>
              <Fact>{t('apps.factApps', { count: uses.length })}</Fact>
              <Fact>{t('apps.factTokens', { count: tokens })}</Fact>
            </>
          }
        >
          <ToolButton icon={Plus} name={t('apps.addApp')} onClick={() => ctx.go('apps')} />
        </PageBar>
      )}
      {!!uses.length && login}
      {uses.map((use) => (
        <UsedApp
          key={use.id}
          ctx={ctx}
          use={use}
          canRequest={!login}
          machine={machine}
          looking={looking}
          look={look}
          opened={opened === use.id}
          open={(on) => open(on ? use.id : undefined)}
        />
      ))}
      {!uses.length && (
        <div className="card blank">
          <Blocks />
          <h2>{t('apps.none')}</h2>
          <button className="btn primary" onClick={() => ctx.go('apps')}>
            {t('apps.choose')}
          </button>
        </div>
      )}
    </div>
  )
}
