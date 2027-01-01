import { memo, useEffect, useMemo, useState } from 'react'
import type { Client, View } from '@fledgent/contracts'
import { ClientLogo } from '../../components/ClientLogo'
import { useI18n } from '../../i18n/I18nProvider'
import { elapsed } from '../../lib/elapsed'
import { names } from '../../lib/clients'
import { running } from '../../services/api'
import { PageControls, usePage } from './PageControls'
import { effort, signals } from './signals'

type Detail = ReturnType<typeof signals>['total']
const fraction = (n: number, d: number) => (d ? n + ' / ' + d : '—')

function Distribution({ row }: { row: Detail }) {
  const { t } = useI18n()
  const parts = [
    ['clean', row.clean, t('productivity.clean')],
    ['mixed', row.mixed, t('productivity.mixed')],
    ['failed', row.failed, t('productivity.failed')],
    ['quiet', row.quiet, t('productivity.quiet')],
    ['excluded', row.limited + row.unknown, t('productivity.excluded')],
  ] as const
  return (
    <div className="prodMix">
      <div className="prodTrack" aria-hidden="true">
        {parts.map(([key, n]) => n > 0 && <i data-result={key} key={key} style={{ flex: n }} />)}
      </div>
      <div>
        {parts.map(
          ([key, n, label]) =>
            (n > 0 || (row.eligible > 0 && key !== 'excluded')) && (
              <small key={key}>
                <i data-result={key} />
                {label} <b>{n}</b>
              </small>
            ),
        )}
      </div>
    </div>
  )
}

function Trend({ row }: { row: Detail }) {
  const { t, fmt } = useI18n()
  const max = Math.max(1, ...row.bars.map((b) => b.sessions))
  return (
    <section className="prodActivity">
      <h2>{t('productivity.scanTrend', { count: row.bars.length })}</h2>
      <div className="prodChartHead">
        <strong>{fmt.number(row.current.sessions)}</strong>
        <small>{t('productivity.prior', { count: row.previous.sessions, days: row.bars.length })}</small>
      </div>
      <div className="prodStack">
        {row.bars.map((b) => {
          const label =
            fmt.day(b.day) +
            ' · ' +
            t('productivity.daySummary', {
              count: b.sessions,
              checks: b.checked,
              fail: b.failed + b.mixed,
            })
          return (
            <span key={b.day} data-tip={label} aria-label={label} role="img">
              <i style={{ height: (100 * b.sessions) / max + '%' }}>
                <i data-result="excluded" style={{ flex: b.unknown + b.limited }} />
                <i data-result="quiet" style={{ flex: b.quiet }} />
                <i data-result="failed" style={{ flex: b.failed }} />
                <i data-result="mixed" style={{ flex: b.mixed }} />
                <i data-result="clean" style={{ flex: b.clean }} />
              </i>
            </span>
          )
        })}
      </div>
      <div className="prodDates">
        <small>{fmt.day(row.bars[0].day)}</small>
        <small>{fmt.day(row.bars[row.bars.length - 1].day)}</small>
      </div>
    </section>
  )
}

function Head({ labels }: { labels: string[] }) {
  return (
    <div className="prodMetricHead" aria-hidden="true">
      {labels.map((label) => (
        <span key={label}>{label}</span>
      ))}
    </div>
  )
}

function Values({ client, labels, values }: { client: Client; labels: string[]; values: string[] }) {
  return (
    <>
      <span className="prodWho">
        <ClientLogo c={client} />
      </span>
      {values.map((value, i) => (
        <span className="prodCell" key={i}>
          <small>{labels[i + 1]}</small>
          <b>{value}</b>
        </span>
      ))}
    </>
  )
}

function Recent({ id, focus }: { id: string; focus?: Client }) {
  const { t, fmt } = useI18n()
  const [rows, set] = useState<ReturnType<typeof effort> | null>()
  useEffect(() => {
    let left = false
    running.usual(id).then(
      (result) => {
        if (!left) set(effort(result.sessions))
      },
      () => {
        if (!left) set(null)
      },
    )
    return () => {
      left = true
    }
  }, [id])
  const labels = [
    t('common.client'),
    t('productivity.sampleSize'),
    t('productivity.activeTime'),
    t('productivity.turns'),
    t('productivity.withError'),
  ]
  const shown = rows?.filter((row) => !focus || focus === row.client)
  return (
    <section className="prodCompare">
      <h2>{t('productivity.effort')}</h2>
      {shown?.length ? (
        <div className="prodRanks card">
          <Head labels={labels} />
          {shown.map((r) => (
            <div key={r.client} className="prodSample">
              <Values
                client={r.client}
                labels={labels}
                values={[
                  fmt.number(r.count),
                  r.active == null
                    ? '—'
                    : elapsed(t, r.active) + (r.timed === r.count ? '' : ' (' + r.timed + ')'),
                  fmt.number(r.turns),
                  fraction(r.failures, r.known),
                ]}
              />
            </div>
          ))}
        </div>
      ) : (
        <small>
          {t(
            rows === undefined
              ? 'productivity.reading'
              : rows === null
                ? 'productivity.unavailable'
                : 'productivity.noRecent',
          )}
        </small>
      )}
    </section>
  )
}

type Props = { projects: View[]; days: number; today: string }

// A terminal, a new notification or a price update can replace every project
// wrapper. Only the scan, test results and project identity affect this page.
export const Signals = memo(
  function Signals({ projects, days, today }: Props) {
    const { t, fmt } = useI18n()
    const [focus, choose] = useState<Client>()
    const { total, byClient, tests, unscanned } = useMemo(
      () => signals(projects, days),
      [projects, days, today],
    )
    const labels = [
      t('productivity.harnesses'),
      t('productivity.sessions'),
      t('productivity.observed'),
      t('productivity.cleanRate'),
      t('productivity.anyFail'),
    ]
    const joint = projects.length === 1 && byClient.length > 1 && total.unknown === 0
    const commands = useMemo(
      () =>
        byClient.map((group) => ({
          client: group.client,
          results: new Map(group.checks.map((c) => [c.command, c])),
        })),
      [byClient],
    )
    const overlap =
      joint &&
      total.checks.some((c) => commands.filter((group) => group.results.has(c.command)).length > 1)
    const selected = byClient.find((r) => r.client === focus)
    const row = selected ?? total
    const shown = useMemo(
      () => (selected ? tests.filter((test) => test.client === selected.client) : tests),
      [tests, selected],
    )
    const scores = usePage(shown)
    const rate = (n: number, d: number) => (d ? fmt.percent(n / d) : '—')
    const metrics = [
      [
        t('productivity.sessions'),
        fmt.number(row.sessions),
        t('productivity.activeDays', { count: row.active }),
      ],
      [t('productivity.observed'), rate(row.checked, row.eligible), fraction(row.checked, row.eligible)],
      [t('productivity.cleanRate'), rate(row.clean, row.checked), fraction(row.clean, row.checked)],
    ]
    return (
      <>
        <div className="prodHero card">
          <section className="prodSignals">
            <div className="prodCompareHead">
              <h2>{selected ? names[selected.client] : t('productivity.allClients')}</h2>
              {selected && (
                <button className="link" onClick={() => choose(undefined)}>
                  {t('productivity.allClients')}
                </button>
              )}
            </div>
            {row.sessions ? (
              <>
                <div className="prodMetrics">
                  {metrics.map(([label, value, note]) => (
                    <div key={label}>
                      <small>{label}</small>
                      <strong>{value}</strong>
                      <small>{note}</small>
                    </div>
                  ))}
                </div>
                <Distribution row={row} />
              </>
            ) : (
              <p>
                {t(unscanned === projects.length ? 'productivity.noScan' : 'productivity.noSessions')}
              </p>
            )}
            {row.unknown > 0 && <small>{t('productivity.legacy', { count: row.unknown })}</small>}
          </section>
          <Trend row={row} />
        </div>
        {byClient.length > 0 && (
          <section className="prodCompare">
            <div className="prodRanks card">
              <Head labels={labels} />
              {byClient.map((r) => (
                <button
                  key={r.client}
                  className="prodHarness"
                  aria-pressed={selected?.client === r.client}
                  onClick={() => choose(selected?.client === r.client ? undefined : r.client)}
                >
                  <Values
                    client={r.client}
                    labels={labels}
                    values={[
                      fmt.number(r.sessions),
                      fraction(r.checked, r.eligible),
                      fraction(r.clean, r.checked),
                      r.checked ? fmt.number(r.mixed + r.failed) : '—',
                    ]}
                  />
                </button>
              ))}
            </div>
          </section>
        )}
        {!!row.sessions && (
          <section className="prodSignals card">
            <h2>
              {t('productivity.checks')}
              {selected && ' · ' + names[selected.client]}
            </h2>
            {joint && !selected && !overlap && !!row.checks.length && (
              <small>{t('productivity.noOverlap')}</small>
            )}
            {!row.checks.length && <small>{t('productivity.noChecks')}</small>}
            {row.checks.map(({ command, passes, fails }) => (
              <div className="prodCommand" key={command}>
                <code>{command}</code>
                <div className="prodTrack">
                  <i data-result="clean" style={{ flex: passes }} />
                  <i data-result="failed" style={{ flex: fails }} />
                </div>
                <span>{t('productivity.passed', { count: passes })}</span>
                <span>{t('productivity.failures', { count: fails })}</span>
                {joint && overlap && !selected && (
                  <div className="prodPairs">
                    {commands.map((group) => {
                      const pair = group.results.get(command)
                      return (
                        <small key={group.client}>
                          {names[group.client]}{' '}
                          <b>{pair ? fraction(pair.passes, pair.passes + pair.fails) : '—'}</b>
                        </small>
                      )
                    })}
                  </div>
                )}
              </div>
            ))}
          </section>
        )}
        {projects.length === 1 && (
          <Recent key={projects[0].id} id={projects[0].id} focus={selected?.client} />
        )}
        {!!shown.length && (
          <section className="prodSignals card">
            <h2>{t('productivity.skillTests')}</h2>
            <PageControls page={scores} />
            {scores.items.map((s, i) => (
              <div className="prodTest" key={i}>
                <span className="prodWho">
                  <ClientLogo c={s.client} />
                </span>
                <span>
                  {s.name}
                  <small>
                    {s.project} · {fmt.time(s.at)}
                  </small>
                </span>
                <b>
                  {fmt.percent(s.before)} → {fmt.percent(s.after)}
                </b>
              </div>
            ))}
          </section>
        )}
      </>
    )
  },
  (a, b) =>
    a.days === b.days &&
    a.today === b.today &&
    a.projects.length === b.projects.length &&
    a.projects.every((p, i) => {
      const next = b.projects[i]
      return (
        p === next ||
        (p.id === next.id &&
          p.name === next.name &&
          p.scan === next.scan &&
          p.evaluation === next.evaluation)
      )
    }),
)
