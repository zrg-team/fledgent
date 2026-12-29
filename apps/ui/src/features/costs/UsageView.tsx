import { type Client, clients, totals, type UsageRow } from '@fledgent/contracts'
import { ChartColumn, Copy } from 'lucide-react'
import { useState } from 'react'
import { Notice } from '../../components/Notice'
import { ByClient } from '../../components/report/ByClient'
import { ChartPart } from '../../components/report/ChartPart'
import { columnsOf } from '../../components/report/series'
import { ShareTable } from '../../components/report/ShareTable'
import { Filters } from '../../components/shelf/Filters'
import { ToolButton, ToolRow } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { daily, recent, since } from '../../lib/dates'
import { Change } from './Change'
import { CostSummary } from './CostSummary'
import { copyableTable } from './copyableTable'
import {
  groupBy,
  type GroupId,
  groups,
  type Metric,
  mkey,
  money,
  placeOf,
  type Row,
  type Totals,
} from './model'
import { OwnUse } from './OwnUse'

/** Whether the client wrote down what a call cost, or the app worked it out. */
const kindOf = (sum: Totals) =>
  sum.unknown
    ? sum.unknown < sum.calls
      ? 'costs.kindPartly'
      : 'costs.kindMissing'
    : !sum.estimatedCalls
      ? 'costs.kindRecorded'
      : sum.reportedCalls
        ? 'costs.kindMixed'
        : 'costs.kindEstimated'

/** Filters, totals, chart and table for the given usage. */
export function UsageView({
  everything,
  machine = false,
  loading,
  period,
  placeName,
  copy,
  setPrice,
  note,
}: {
  everything: UsageRow[]
  /** The usage is of the whole computer, so folders can be compared. */
  machine?: boolean
  loading: boolean
  /** The last so many days, or 0 for all of them. */
  period: number
  placeName: (place: string) => string
  copy: (text: string) => void
  /** Goes to where the price of a model can be set. */
  setPrice: (model: string) => void
  /** What the figures cover. */
  note: string
}) {
  const { t, fmt } = useI18n()
  const [place, scope] = useState('all'),
    [client, select] = useState<Client>(),
    [model, choose] = useState('all'),
    [group, setGroup] = useState<GroupId>('model'),
    [mode, setMode] = useState<Metric>()
  function narrow(to: { place?: string; client?: Client }) {
    if ('place' in to) scope(to.place!)
    if ('client' in to) select(to.client)
    choose('all')
  }
  const places = [...groupBy(everything, placeOf)]
    .map(([key, list]) => ({ key, tokens: totals(list).tokens }))
    .sort((x, y) => y.tokens - x.tokens)
  const here = everything.filter((r) => place === 'all' || placeOf(r) === place)
  const models = new Map(here.filter((r) => !client || r.client === client).map((r) => [mkey(r), r]))
  const ofModel = here.filter((r) => model === 'all' || mkey(r) === model)
  const days = recent(2 * period),
    before = days.splice(0, period),
    inTime = period ? ofModel.filter((r) => days.includes(r.day)) : ofModel
  const mine = (r: UsageRow) => !client || r.client === client
  const rows = inTime.filter(mine),
    spend = totals(rows),
    prev = totals(ofModel.filter((r) => mine(r) && before.includes(r.day)))
  const monetary = spend.calls > spend.unknown,
    metric = mode === 'tokens' || !monetary ? 'tokens' : 'usd'
  const value = (sum: Totals) => (metric === 'usd' ? sum.amount : sum.tokens),
    show = metric === 'usd' ? fmt.usd : fmt.compact
  // An amount says nothing about more or less when some calls have no price.
  const compares = value(prev) > 0 && (metric === 'tokens' || !(spend.unknown || prev.unknown))
  const first = rows.reduce((day, r) => (r.day && r.day < day ? r.day : day), recent(1)[0]),
    time = period ? daily(period) : since(first)
  const groupIds = (Object.keys(groups) as GroupId[]).filter((id) => machine || id !== 'folder'),
    unpriced = rows.find((r) => r.kind === 'unknown')
  const nameOf = {
    model: ({ r }: Row) => r.model,
    folder: ({ key }: Row) => placeName(key),
    client: ({ r }: Row) => names[r.client],
    part: ({ r }: Row) => t(`costs.part_${r.part}`),
  }
  const opens: Partial<Record<GroupId, (row: Row) => void>> = {
    ...(machine && { model: ({ key }) => setPrice(key) }),
    folder: ({ key }) => (narrow({ place: key }), setGroup('model')),
    client: ({ r }) => (narrow({ client: r.client }), setGroup('model')),
  }
  return (
    <>
      <ToolRow>
        {machine && (
          <select
            aria-label={t('costs.folder')}
            value={place}
            onChange={(e) => narrow({ place: e.target.value })}
          >
            <option value="all">{t('costs.allFolders')}</option>
            {places.map(({ key }) => (
              <option key={key} value={key}>
                {placeName(key)}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label={t('common.client')}
          value={client ?? 'all'}
          onChange={(e) => narrow({ client: clients.find((c) => c === e.target.value) })}
        >
          <option value="all">{t('common.allClients')}</option>
          {clients.map((c) => (
            <option key={c} value={c}>
              {names[c]}
            </option>
          ))}
        </select>
        <select aria-label={t('common.model')} value={model} onChange={(e) => choose(e.target.value)}>
          <option value="all">{t('costs.allModels')}</option>
          {[...models].map(([key, r]) => (
            <option key={key} value={key}>
              {names[r.client]} · {r.model}
            </option>
          ))}
        </select>
      </ToolRow>
      {!rows.length ? (
        <div className="card blank">
          <ChartColumn />
          <h2>{t(loading ? 'costs.loadingTitle' : 'costs.emptyTitle')}</h2>
          {!loading && <p>{t('costs.emptyBody')}</p>}
        </div>
      ) : (
        <>
          <div className="card report">
            <CostSummary spend={spend} />
            <div className="reportParts">
              <ChartPart
                title={t(
                  metric === 'usd' ? `costs.costPer_${time.unit}` : `costs.tokensPer_${time.unit}`,
                )}
                about={
                  compares ? (
                    <Change by={(value(spend) - value(prev)) / value(prev)} days={period} />
                  ) : (
                    t(`report.each_${time.unit}`)
                  )
                }
                units={[
                  { id: 'usd', name: 'USD', disabled: !monetary },
                  { id: 'tokens', name: t('costs.tokensUnit') },
                ]}
                unit={metric}
                choose={setMode}
                list={columnsOf(
                  rows,
                  time,
                  { t, fmt },
                  (own) => value(totals(own)),
                  (own) => {
                    const sum = totals(own),
                      both = [money(fmt, sum), t('costs.tokens', { tokens: fmt.number(sum.tokens) })]
                    if (metric === 'tokens') both.reverse()
                    return { sum: both[0], more: both[1] }
                  },
                )}
                show={show}
                tick={(n) => show(n).replace(/[.,]00$/, '')}
              />
              <ByClient
                values={clients.map((c) => value(totals(inTime.filter((r) => r.client === c))))}
                show={(n) => (n || metric === 'tokens' ? show(n) : '—')}
                chosen={client}
                pick={(to) => narrow({ client: to })}
              />
            </div>
            <OwnUse rows={rows} spend={spend} />
          </div>
          {unpriced && (
            <Notice>
              {t('costs.unpriced', {
                calls: fmt.number(spend.unknown),
                tokens: fmt.number(spend.missingTokens),
              })}{' '}
              <button className="link" onClick={() => setPrice(mkey(unpriced))}>
                {t('costs.setPrice')}
              </button>
            </Notice>
          )}
          <ToolRow
            tools={
              <ToolButton
                quiet
                icon={Copy}
                name={t('costs.copyTable')}
                onClick={() => copy(copyableTable(rows, placeName, t))}
              />
            }
          >
            <Filters
              label={t('costs.groupBy')}
              items={groupIds.map((id) => ({ id, name: t(groups[id].label) }))}
              chosen={group}
              choose={setGroup}
            />
          </ToolRow>
          <ShareTable
            name={t(groups[group].label)}
            columns={[
              t('costs.calls'),
              t('costs.input'),
              t('costs.output'),
              t('costs.cacheRead'),
              t('costs.cacheWrite'),
            ]}
            sum={t('costs.cost')}
            tip={group === 'model' ? t('costs.setPrice') : t('report.only')}
            lines={[...groupBy(rows, groups[group].of)]
              .map(([key, list]) => ({ key, r: list[0], sum: totals(list) }))
              .sort((x, y) => value(y.sum) - value(x.sum))
              .map((row) => {
                const { key, r, sum } = row,
                  open = opens[group]
                return {
                  ...{ key, name: nameOf[group](row), sum: money(fmt, sum), note: t(kindOf(sum)) },
                  full: group === 'folder' ? r.folder : undefined,
                  client: group === 'model' || group === 'client' ? r.client : undefined,
                  share: value(sum) / (value(spend) || 1),
                  cells: [sum.calls, sum.input, sum.output, sum.read, sum.write].map(fmt.number),
                  open: open && (() => open(row)),
                }
              })}
          />
        </>
      )}
      <p className="shelfNote">{note}</p>
    </>
  )
}
