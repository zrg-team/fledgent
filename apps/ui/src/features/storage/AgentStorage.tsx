import { translateText } from '@fledgent/i18n'
import { BrushCleaning, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { Fact, PageBar } from '../../components/PageBar'
import { ToolButton } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { CleanUp, oldOnes } from './CleanUp'
import { packSaves, sizeOf } from './model'
import { StorageView } from './StorageView'
import { useStorage } from './useStorage'

/** The sessions of one project. What the clients themselves take is on the page for the computer. */
export function AgentStorage({ ctx }: { ctx: Ctx }) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const { totals, problem, load, reading } = useStorage(ctx, false)
  const [cleaning, setCleaning] = useState(false)
  const rows = (totals?.rows ?? []).filter((r) => r.agent === a.id),
    old = oldOnes(rows)
  return (
    <div className="page">
      <PageBar facts={<Fact>{t(totals ? 'storage.aboutAgent' : 'storage.measuring')}</Fact>}>
        <ToolButton
          quiet
          icon={RefreshCw}
          name={t('costs.update')}
          busy={reading}
          disabled={reading || ctx.working}
          onClick={() => void load()}
        />
        {old.packs > 0 && (
          <ToolButton
            main
            icon={BrushCleaning}
            name={t('storage.cleanSize', { size: '≈ ' + sizeOf(fmt, packSaves(old.packBytes)) })}
            disabled={ctx.working}
            onClick={() => setCleaning(true)}
          />
        )}
      </PageBar>
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      <StorageView
        ctx={ctx}
        agent={a.id}
        rows={rows}
        loading={!totals && !problem}
        placeName={() => a.name}
      />
      {cleaning && <CleanUp ctx={ctx} rows={rows} agent={a.id} close={() => setCleaning(false)} />}
    </div>
  )
}
