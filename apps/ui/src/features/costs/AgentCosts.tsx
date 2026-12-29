import { translateText } from '@fledgent/i18n'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { PageBar } from '../../components/PageBar'
import { ToolButton } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { Period } from './Period'
import { UsageView } from './UsageView'
import { useUsage } from './useUsage'

/** What one agent used, and nothing else. Plans and prices are on the page for the computer. */
export function AgentCosts({ ctx }: { ctx: Ctx }) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const { data, problem, loading, updating } = useUsage(ctx)
  const [period, range] = useState(14)
  return (
    <div className="page">
      <PageBar
        facts={
          <>
            <span>
              {data?.at
                ? t('costs.updated', { time: fmt.time(data.at) })
                : t('costs.subtitleAgentEmpty', { name: a.name })}
            </span>
            <span>USD</span>
          </>
        }
      >
        <Period chosen={period} choose={range} />
        {/* The figures come by themselves. This is for who does not want to wait. */}
        <ToolButton
          quiet
          icon={RefreshCw}
          name={t('costs.update')}
          busy={updating}
          disabled={ctx.working || updating}
          onClick={() => ctx.rescanCosts(false)}
        />
      </PageBar>
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      <UsageView
        everything={(data?.rows ?? []).filter((r) => r.agent === a.id)}
        loading={loading}
        period={period}
        placeName={() => a.name}
        copy={ctx.copy}
        setPrice={() => ctx.go('machineCosts')}
        note={t('costs.agentNote')}
      />
    </div>
  )
}
