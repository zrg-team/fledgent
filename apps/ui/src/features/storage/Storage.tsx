import { translateText } from '@fledgent/i18n'
import { BrushCleaning, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import type { AppCtx } from '../../app/context'
import { Heading } from '../../components/Heading'
import { More } from '../../components/More'
import { Notice } from '../../components/Notice'
import { ToolButton } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { namesOf, ownText } from '../../lib/clients'
import { shortPath } from '../../lib/paths'
import { CleanUp } from './CleanUp'
import { packers, rooms, sizeOf } from './model'
import { Rooms } from './Rooms'
import { StorageView } from './StorageView'
import { useStorage } from './useStorage'

/** What the agents of this computer take on the disk, and what of it can go. */
export function Storage({ ctx }: { ctx: AppCtx }) {
  const { t, fmt } = useI18n()
  const figures = useStorage(ctx, true)
  const { totals, parts, old, problem, load, reading } = figures
  const [cleaning, setCleaning] = useState(false)
  const rows = totals?.rows ?? []
  const list = rooms(rows, parts?.parts ?? [])
  const all = list.reduce((n, x) => n + x.bytes, 0),
    free = list.reduce((n, x) => n + x.free, 0)
  const placeName = (key: string) =>
    key.startsWith('agent:')
      ? (ctx.db.agents.find((a) => 'agent:' + a.id === key)?.name ?? t('costs.noFolder'))
      : key
        ? shortPath(key.slice('folder:'.length))
        : t('costs.noFolder')
  return (
    <div className="page">
      <Heading
        title={t('storage.title')}
        sub={
          parts
            ? parts.free === null
              ? t('storage.subtitle', { used: sizeOf(fmt, all) })
              : t('storage.subtitleFree', { used: sizeOf(fmt, all), free: sizeOf(fmt, parts.free) })
            : t('storage.measuring')
        }
      >
        <div className="flex">
          <ToolButton
            quiet
            icon={RefreshCw}
            name={t('costs.update')}
            busy={reading}
            disabled={reading || ctx.working}
            onClick={() => void load()}
          />
          <ToolButton
            main
            icon={BrushCleaning}
            name={free >= 1e6 ? t('storage.cleanSize', { size: sizeOf(fmt, free) }) : t('storage.clean')}
            // What can go is only known for sure after this look.
            disabled={!parts || old || ctx.working}
            onClick={() => setCleaning(true)}
          />
        </div>
      </Heading>
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      {list.length > 0 && <Rooms list={list} measured={!!parts} />}
      <StorageView ctx={ctx} rows={rows} loading={!totals && !problem} placeName={placeName} />
      <More title={t('storage.method')}>
        <p>{t('storage.methodScope')}</p>
        <p>
          {[
            t('storage.methodPack', { clients: fmt.list(namesOf(packers)) }),
            ...packers.map((c) => ownText(t, c, 'packed')),
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
        <p>{t('storage.methodDelete')}</p>
        <p>{t('storage.methodClean')}</p>
      </More>
      {cleaning && parts && (
        <CleanUp ctx={ctx} parts={parts.parts} rows={rows} close={() => setCleaning(false)} />
      )}
    </div>
  )
}
