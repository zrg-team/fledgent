import type { Client, Guides, Note, Skill } from '@fledgent/contracts'
import { ArrowRight, ChevronRight, ListChecks, Sprout } from 'lucide-react'
import type { CSSProperties } from 'react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { docFile, skillLabel, sessionClients } from '../../lib/skills'
import { GuideDetails } from '../guides/GuideDetails'
import { ownGuide } from '../guides/model'
import { OwnGuide } from '../guides/OwnGuide'
import { CommandDetails } from '../library/CommandDetails'
import { RuleDetails } from '../library/RuleDetails'
import { type Selection, commandList } from './graph'

/** Everything about one node, beside the map. */
export function Inspector({
  ctx,
  sel,
  guides,
  close,
  inspect,
  lineage,
}: {
  ctx: Ctx
  sel: Selection
  guides?: Guides
  close: () => void
  inspect: (n: Note) => void
  lineage: (s: Skill) => void
}) {
  const { t, fmt } = useI18n()
  const { a, go } = ctx
  const all = a.policy.skills ?? []
  const n =
    sel.pane === 'proof' ? [...a.pending, ...a.policy.rules].find((x) => x.id === sel.key) : undefined
  const active = n && a.policy.rules.some((e) => e.id === n.id)
  const cmd = sel.pane === 'command' ? commandList(a).find((c) => c.id === sel.key) : undefined
  const src = sel.pane === 'source' ? (sel.key as Client) : undefined
  const file = sel.pane === 'document' ? sel.key : undefined
  const guide = sel.pane === 'guide' ? guides?.files.find((f) => f.path === sel.key) : undefined,
    own = sel.pane === 'guide' && sel.key === ownGuide
  if (!n && !cmd && !src && !file && !guide && !own) return null
  // What the sessions of one client have taught.
  const taught = src ? all.filter((x) => sessionClients(x).includes(src)) : [],
    rules = src
      ? [...a.pending, ...a.policy.rules].filter((r) => r.sessions.some((k) => k.startsWith(src + '-')))
      : []
  return (
    <DetailsPanel of={sel.pane + sel.key} close={close}>
      {n ? (
        <RuleDetails ctx={ctx} n={n}>
          <button className="link" onClick={() => go(active ? 'library' : 'inbox')}>
            {t(active ? 'map.viewProfile' : 'map.allProposals')} <ArrowRight />
          </button>
        </RuleDetails>
      ) : cmd ? (
        <CommandDetails ctx={ctx} c={cmd}>
          <button className="link" onClick={() => go('library')}>
            {t('map.viewProfile')} <ArrowRight />
          </button>
        </CommandDetails>
      ) : file ? (
        <>
          <div className="eyeline">{t('map.documentOf', { name: a.name })}</div>
          <h2>{file}</h2>
          <div className="rowList">
            {all
              .filter((x) => x.origin === 'resource' && docFile(x) === file)
              .map((x) => (
                <button key={x.name} onClick={() => lineage(x)}>
                  <span>{skillLabel(x, t)}</span>
                  <small>{t('common.lines', { count: x.source_trajectories.length })}</small>
                  <ChevronRight />
                </button>
              ))}
          </div>
        </>
      ) : src ? (
        <>
          <div className="eyeline">
            {a.name} · {t('common.sessions', { count: a.scan.totals[src] })}
          </div>
          <h2>{names[src]}</h2>
          <div className="dayChart" style={{ '--k': `var(--${src})` } as CSSProperties}>
            {Object.entries(a.scan.daily)
              .sort()
              .slice(-21)
              .map(([day, v]) => (
                <span
                  key={day}
                  style={{
                    height:
                      (v[src] / Math.max(...Object.values(a.scan.daily).map((x) => x[src]), 1)) * 100 +
                      '%',
                  }}
                  title={day + ' · ' + v[src]}
                />
              ))}
          </div>
          <small>{t('map.sessionsPerDay', { time: fmt.time(a.scan.at) })}</small>
          {(taught.length > 0 || rules.length > 0) && (
            <div className="rowList">
              {taught.map((x) => (
                <button key={x.name} onClick={() => lineage(x)}>
                  <Sprout />
                  <span>{skillLabel(x, t)}</span>
                  <ChevronRight />
                </button>
              ))}
              {rules.map((r) => (
                <button key={r.id} onClick={() => inspect(r)}>
                  <ListChecks />
                  <span>{r.text}</span>
                  <ChevronRight />
                </button>
              ))}
            </div>
          )}
          <button className="btn primary" onClick={() => go('settings')}>
            {t('map.agentSources')}
          </button>
        </>
      ) : own ? (
        <OwnGuide ctx={ctx} />
      ) : guide ? (
        <GuideDetails ctx={ctx} f={guide} />
      ) : null}
    </DetailsPanel>
  )
}
