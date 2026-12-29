import { type Client } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { RefreshCw, SlidersHorizontal } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { AppCtx } from '../../app/context'
import { Heading } from '../../components/Heading'
import { More } from '../../components/More'
import { Notice } from '../../components/Notice'
import { ToolButton } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { shortPath } from '../../lib/paths'
import { mkey } from './model'
import { Period } from './Period'
import { Plans } from './Plans'
import { Pricing } from './Pricing'
import { UsageView } from './UsageView'
import { useLimits } from './useLimits'
import { useUsage } from './useUsage'

/** The subscriptions on this computer, and what every folder on it used. */
export function Costs({ ctx }: { ctx: AppCtx }) {
  const { t, fmt } = useI18n()
  const { db } = ctx
  const { data, show, problem, load, loading, updating } = useUsage(ctx)
  const asking = useLimits(show)
  // The first visit reads the history by itself.
  const first = useRef(true)
  useEffect(() => {
    if (!data || data.at !== null || !first.current) return
    first.current = false
    void ctx.rescanCosts(false)
  }, [data])
  const [rate, edit] = useState<string>(),
    [period, range] = useState(14)
  const rows = data?.rows ?? []
  const models: { client: Client; model: string }[] = [
    ...new Map([...rows, ...(db.rates ?? [])].map((r) => [mkey(r), r])).values(),
  ]
  const start = rows.find((r) => r.kind === 'unknown') ?? models[0]
  const placeName = (key: string) =>
    key.startsWith('agent:')
      ? (db.agents.find((a) => 'agent:' + a.id === key)?.name ?? t('costs.noFolder'))
      : key
        ? shortPath(key.slice('folder:'.length))
        : t('costs.noFolder')
  const missing = data?.unmetered[''] ?? 0,
    skipped = data?.skipped ?? 0
  const notFound = (data?.missing ?? []).map((c) => names[c])
  const hasIssues = !!(missing || skipped || notFound.length)
  return (
    <div className="page">
      <Heading
        title={t('costs.title')}
        sub={data?.at ? t('costs.subtitle', { time: fmt.time(data.at) }) : t('costs.subtitleEmpty')}
      >
        <div className="flex">
          <Period chosen={period} choose={range} />
          <ToolButton
            quiet
            icon={SlidersHorizontal}
            name={t('costs.pricesTitle')}
            disabled={!start}
            onClick={() => edit(mkey(start))}
          />
          <ToolButton
            quiet
            icon={RefreshCw}
            name={t('costs.update')}
            busy={updating || asking}
            disabled={ctx.working || updating}
            onClick={() => ctx.rescanCosts(true)}
          />
        </div>
      </Heading>
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      {data && <Plans plans={data.plans} asking={asking || updating} />}
      <UsageView
        machine
        everything={rows}
        loading={loading}
        period={period}
        placeName={placeName}
        copy={ctx.copy}
        setPrice={edit}
        note={
          hasIssues
            ? t('costs.issues', { missing, skipped }) +
              (notFound.length ? ' · ' + t('costs.someSourcesMissing') : '')
            : t('costs.dailyData')
        }
      />
      <More title={t('costs.method')}>
        <p>{t('costs.methodPrices')}</p>
        <p>{t('costs.methodScope')}</p>
        <p>{t('costs.methodPlans')}</p>
        <p>{t('costs.methodCounts')}</p>
        <small>
          {t('costs.coverage', { missing, skipped })}{' '}
          {notFound.length > 0 && ' · ' + t('costs.missingSources', { clients: notFound.join(', ') })}
        </small>
      </More>
      {rate && models.length > 0 && (
        <Pricing
          options={models}
          prices={data?.prices ?? []}
          start={rate}
          ctx={ctx}
          close={(saved) => {
            edit(undefined)
            if (saved) void load()
          }}
        />
      )}
    </div>
  )
}
