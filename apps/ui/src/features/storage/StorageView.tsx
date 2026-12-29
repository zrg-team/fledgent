import { type Client, clients, type SessionFilter, type StorageRow } from '@fledgent/contracts'
import { HardDrive } from 'lucide-react'
import { useState } from 'react'
import type { AppCtx } from '../../app/context'
import { ByClient } from '../../components/report/ByClient'
import { ChartPart } from '../../components/report/ChartPart'
import { columnsOf } from '../../components/report/series'
import { ShareTable } from '../../components/report/ShareTable'
import { Filters } from '../../components/shelf/Filters'
import { Numbers } from '../../components/shelf/Numbers'
import { SearchBox } from '../../components/shelf/SearchBox'
import { ToolRow } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { dayOf, daysAgo, since } from '../../lib/dates'
import { type Measure, packSaves, placeOf, sizeOf, sum } from './model'
import { SessionTable } from './SessionTable'

const periods = [0, 7, 30, 90]
const old = 30
type Group = 'session' | 'folder' | 'client'

/** Filters, totals, chart and table of the sessions, the way the costs are shown. */
export function StorageView({
  ctx,
  rows: everything,
  agent,
  loading,
  placeName,
}: {
  ctx: AppCtx
  rows: StorageRow[]
  /** Only this project. */
  agent?: string
  loading: boolean
  placeName: (place: string) => string
}) {
  const { t, fmt } = useI18n()
  const [place, scope] = useState('all'),
    [client, select] = useState<Client>(),
    [unused, setUnused] = useState(0),
    [group, setGroup] = useState<Group>('session'),
    [measure, setMeasure] = useState<Measure>('bytes'),
    [text, setText] = useState('')
  const before = unused ? daysAgo(unused) : undefined
  const by = <Key extends string>(rows: StorageRow[], of: (r: StorageRow) => Key) =>
    [...new Set(rows.map(of))]
      .map((key) => ({ key, sum: sum(rows.filter((r) => of(r) === key)) }))
      .sort((a, b) => b.sum.bytes - a.sum.bytes)
  const here = everything.filter(
    (r) => (place === 'all' || placeOf(r) === place) && (!before || r.day < dayOf(before)),
  )
  const rows = here.filter((r) => !client || r.client === client),
    total = sum(rows),
    rare = sum(rows.filter((r) => r.day < dayOf(daysAgo(old))))
  const time = since(rows.reduce((day, r) => (r.day < day ? r.day : day), dayOf(daysAgo(0))))
  const show = (n: number) => (measure === 'bytes' ? sizeOf(fmt, n) : fmt.number(n)),
    sessions = (count: number) => t('storage.sessions', { count })
  const filter: SessionFilter = {
    agent: agent ?? (place.startsWith('agent:') ? place.slice(6) : undefined),
    folder: place.startsWith('folder:') ? place.slice(7) : undefined,
    ...{ client, before, text: text.trim() || undefined },
  }
  const groups: { id: Group; name: string }[] = [
    { id: 'session', name: t('storage.session') },
    ...(agent ? [] : [{ id: 'folder' as const, name: t('costs.folder') }]),
    { id: 'client', name: t('common.client') },
  ]
  return (
    <>
      <ToolRow>
        {!agent && (
          <select aria-label={t('costs.folder')} value={place} onChange={(e) => scope(e.target.value)}>
            <option value="all">{t('costs.allFolders')}</option>
            {by(everything, placeOf)
              .filter(({ key }) => key)
              .map(({ key }) => (
                <option key={key} value={key}>
                  {placeName(key)}
                </option>
              ))}
          </select>
        )}
        <select
          aria-label={t('common.client')}
          value={client ?? 'all'}
          onChange={(e) => select(clients.find((c) => c === e.target.value))}
        >
          <option value="all">{t('common.allClients')}</option>
          {clients.map((c) => (
            <option key={c} value={c}>
              {names[c]}
            </option>
          ))}
        </select>
        <Filters
          label={t('storage.lastUsed')}
          items={periods.map((id) =>
            id
              ? { id, name: t('storage.unused', { count: id }) }
              : { id, name: t('storage.anyTime'), long: t('storage.anyLastUse') },
          )}
          chosen={unused}
          choose={setUnused}
        />
      </ToolRow>
      {!rows.length ? (
        <div className="card blank">
          <HardDrive />
          <h2>{t(loading ? 'storage.loadingTitle' : 'storage.emptyTitle')}</h2>
          {!loading && <p>{t('storage.emptyBody')}</p>}
        </div>
      ) : (
        <>
          <div className="card report">
            <Numbers
              name=""
              items={[
                {
                  name: t('storage.totalSize'),
                  value: sizeOf(fmt, total.bytes),
                  note: [
                    sessions(total.sessions),
                    total.agents > 0 && t('storage.subAgents', { count: total.agents }),
                  ]
                    .filter(Boolean)
                    .join(' · '),
                },
                {
                  name: t('storage.rarely'),
                  value: sizeOf(fmt, rare.bytes),
                  note: sessions(rare.sessions),
                },
                {
                  name: t('storage.canPack'),
                  value: total.packs ? '≈ ' + sizeOf(fmt, packSaves(total.packBytes)) : '—',
                  note: total.packs ? sessions(total.packs) : t('storage.nothingToPack'),
                },
                {
                  name: t('storage.saved'),
                  value: sizeOf(fmt, total.saved),
                  note: t('storage.packedSessions', { count: total.packed }),
                },
              ]}
            />
            <div className="reportParts">
              <ChartPart
                title={t('storage.byLastUse')}
                about={t(`report.each_${time.unit}`)}
                units={(['bytes', 'sessions'] as const).map((id) => ({
                  id,
                  name: t(`storage.measure_${id}`),
                }))}
                unit={measure}
                choose={setMeasure}
                list={columnsOf(
                  rows,
                  time,
                  { t, fmt },
                  (own) => sum(own)[measure],
                  (own) => {
                    const { bytes, sessions: count } = sum(own),
                      both = [sizeOf(fmt, bytes), sessions(count)]
                    if (measure === 'sessions') both.reverse()
                    return { sum: both[0], more: both[1] }
                  },
                )}
                show={show}
                whole={measure === 'sessions'}
              />
              <ByClient
                values={clients.map((c) => sum(here.filter((r) => r.client === c))[measure])}
                show={show}
                chosen={client}
                pick={select}
              />
            </div>
          </div>
          <ToolRow>
            <Filters label={t('costs.groupBy')} items={groups} chosen={group} choose={setGroup} />
            {group === 'session' && (
              <SearchBox
                label={t('storage.search')}
                placeholder={t('storage.search')}
                value={text}
                change={setText}
                clear={() => setText('')}
              />
            )}
          </ToolRow>
          {group === 'session' ? (
            <SessionTable
              // Another filter is another list, so nothing of the old one stays marked.
              key={JSON.stringify([filter.agent, filter.folder, client, unused])}
              ctx={ctx}
              filter={filter}
              placeName={agent ? undefined : placeName}
              changed={rows}
            />
          ) : (
            <ShareTable
              name={t(group === 'client' ? 'common.client' : 'costs.folder')}
              columns={[t('storage.sessionsShort'), t('storage.lastUsed'), t('storage.savedShort')]}
              sum={t('storage.size')}
              tip={t('report.only')}
              lines={by(rows, group === 'client' ? (r) => r.client : placeOf).map(({ key, sum: s }) => {
                const own = clients.find((c) => group === 'client' && c === key)
                return {
                  ...{ key, client: own, share: s.bytes / (total.bytes || 1) },
                  name: own ? names[own] : placeName(key),
                  full: key.startsWith('folder:') ? key.slice(7) : undefined,
                  cells: [
                    fmt.number(s.sessions),
                    fmt.time(s.used),
                    s.saved ? sizeOf(fmt, s.saved) : '—',
                  ],
                  sum: sizeOf(fmt, s.bytes),
                  note: fmt.percent(s.bytes / (total.bytes || 1)),
                  open: key
                    ? () => {
                        if (own) select(own)
                        else scope(key)
                        setGroup('session')
                      }
                    : undefined,
                }
              })}
            />
          )}
        </>
      )}
      <p className="shelfNote">{t('storage.note')}</p>
    </>
  )
}
