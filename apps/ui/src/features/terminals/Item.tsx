import { clientFacts, type Client, type StepRow } from '@fledgent/contracts'
import { memo, type ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import type { Item as ItemOf, ResultRow } from './source'
import { commandKey, isQuiet } from './look'
import { Markdown } from './Markdown'
import { capital, Row, Step } from './Step'

/** What is open for a line that sums up several steps. The first of them gives it its name. */
export const groupKey = (id: string) => 'all:' + id

type Props = {
  item: ItemOf
  client: Client
  results: Map<string, ResultRow>
  /** It is the last one, so a step without a result is still running. */
  runs: boolean
  columns: number
  expanded: boolean
  opened: ReadonlySet<string>
  toggle: (key: string) => void
  /** The row that a search has found. */
  hit?: string
}

/** One part of a conversation. It is drawn again only when something in it is new. */
export const Item = memo(
  function Item({ item: x, client, results, runs, columns, expanded, opened, toggle, hit }: Props) {
    const { t, fmt } = useI18n()
    if (x.kind === 'compact') {
      const key = 'compact:' + x.id
      const open = opened.has(key)
      const label = <>✻ {t('terminals.compacted')}</>
      return (
        <div className="tkItemBox">
          {x.summary ? (
            <details className="tkLooked" open={open}>
              <summary
                onClick={(e) => {
                  e.preventDefault()
                  toggle(key)
                }}
              >
                {label}
              </summary>
              {open && <Markdown text={x.summary} />}
            </details>
          ) : (
            <p className="tkDim">{label}</p>
          )}
        </div>
      )
    }
    if (x.kind === 'message')
      return (
        <div className="tkItemBox" data-hit={x.id === hit || undefined}>
          <Row kind="message" sign={clientFacts[client].look.signs.ask} title={fmt.time(x.at)}>
            <p className="tkDim">{t('messages.fromSession', { name: x.from })}</p>
            <Markdown text={x.text} />
          </Row>
        </div>
      )
    if (x.kind !== 'steps')
      return (
        <div className="tkItemBox" data-hit={x.id === hit || undefined}>
          <Row kind={x.kind} sign={clientFacts[client].look.signs[x.kind]} title={fmt.time(x.at)}>
            <Markdown text={x.text} />
          </Row>
        </div>
      )
    const steps = () =>
      x.steps.map((step) => (
        <Step
          key={step.id}
          client={client}
          step={step}
          result={results.get(step.id)}
          runs={runs && !results.has(step.id)}
          columns={columns}
          commandOpen={expanded !== opened.has(commandKey(step.id))}
          open={expanded !== opened.has(step.id)}
          toggle={toggle}
        />
      ))
    // Earlier steps can join it at the front.
    const open = x.steps.find((s) => opened.has(groupKey(s.id)))
    return (
      <div className="tkItemBox" data-hit={x.steps.some((s) => s.id === hit) || undefined}>
        {!expanded && isQuiet(client, x.steps[0]!) ? (
          <Looked
            steps={x.steps}
            client={client}
            open={!!open}
            toggle={() => toggle(groupKey((open ?? x.steps[0]!).id))}
          >
            {steps}
          </Looked>
        ) : (
          steps()
        )}
      </div>
    )
  },
  (a, b) => {
    if (a.client !== b.client || a.runs !== b.runs || a.toggle !== b.toggle) return false
    const { item: x } = a,
      { item: y } = b
    if (x.kind === 'compact')
      return x === y && a.opened.has('compact:' + x.id) === b.opened.has('compact:' + x.id)
    if (x.kind !== 'steps' || y.kind !== 'steps') return x === y && (x.id === a.hit) === (x.id === b.hit)
    if (a.columns !== b.columns || a.expanded !== b.expanded) return false
    const same = (s: StepRow, i: number) =>
      s === y.steps[i] &&
      a.results.get(s.id) === b.results.get(s.id) &&
      (s.id === a.hit) === (s.id === b.hit) &&
      [s.id, commandKey(s.id), groupKey(s.id)].every((key) => a.opened.has(key) === b.opened.has(key))
    return x.steps.length === y.steps.length && x.steps.every(same)
  },
)

/** How often it read, searched and called something. The steps themselves open with a click. */
function Looked({
  steps,
  client,
  open,
  toggle,
  children,
}: {
  steps: StepRow[]
  client: Client
  open: boolean
  toggle: () => void
  children: () => ReactNode
}) {
  const { t } = useI18n()
  const count = (act: StepRow['act']) => steps.filter((s) => s.act === act).length
  const servers = steps.flatMap((s) => (s.act === 'mcp' ? [s.label.split(' · ')[0]!] : []))
  const text = [
    count('read') && t('terminals.did_read', { count: count('read') }),
    count('search') && t('terminals.did_search', { count: count('search') }),
    servers.length && t('terminals.did_mcp', { name: [...new Set(servers)].join(', ') }),
    count('plan') && t('terminals.did_plan'),
    count('wait') && t('terminals.did_wait'),
  ]
  return (
    <details className="tkLooked" open={open}>
      <summary
        onClick={(e) => {
          e.preventDefault()
          toggle()
        }}
      >
        {capital(text.filter(Boolean).join(', '))
          .split(/(\d+)/)
          .map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}
        {!open && clientFacts[client].look.opens && ' ' + t('terminals.expandKeys')}
      </summary>
      {open && children()}
    </details>
  )
}
