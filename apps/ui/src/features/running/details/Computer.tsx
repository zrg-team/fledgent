import { clients } from '@fledgent/contracts'
import { ChevronRight, SquareTerminal } from 'lucide-react'
import { useState } from 'react'
import { Logo } from '../../../components/Logo'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { iconOf } from '../icons'
import type { Session } from '../model'
import type { Open } from '../nodes'
import { isOwnRun } from '../ownRuns'
import { groupsOf, loadOf, sumOf } from '../resources'
import { canStop, StopTask } from '../StopTask'
import { Aggregate, Figures, Part, UseHead } from './parts'

/**
 * What a session takes from the computer, in its two parts: the client itself, and everything that it has
 * started. Each row opens into its programs, and the last line is the sum of the rows above it.
 */
export function Computer({ s, open }: { s: Session; open: Open }) {
  const { t, fmt } = useI18n()
  const [opened, set] = useState<ReadonlySet<string>>(new Set())
  const all = loadOf(s)
  if (!all.count) return null
  if (isOwnRun(s)) return <Aggregate sum={all} />
  const groups = groupsOf(s),
    own = groups.find((g) => g.id === null)?.sum ?? sumOf([])
  const rest = all.memory - own.memory
  function toggle(id: string) {
    const next = new Set(opened)
    if (!next.delete(id)) next.add(id)
    set(next)
  }
  return (
    <Part
      name={t('running.computer')}
      value={t('running.loadShort', {
        cpu: fmt.percent(all.cpu / 100),
        memory: fmt.bytes(all.memory),
      })}
    >
      <div className="rnTwo">
        <div className="rnSplit">
          <i data-key="own" style={{ flexGrow: own.memory }} />
          {rest > 0 && <i data-key="rest" style={{ flexGrow: rest }} />}
        </div>
        <small>
          <span>
            <i data-key="own" />
            {names[s.client]} <b>{fmt.bytes(own.memory)}</b>
          </span>
          {rest > 0 && (
            <span>
              <i data-key="rest" />
              {t('running.startedByIt')} <b>{fmt.bytes(rest)}</b>
            </span>
          )}
        </small>
      </div>
      <div className="rnUse" role="table">
        <UseHead />
        {groups.map((g) => {
          const id = g.id ?? ':client'
          const Icon = g.task ? iconOf(g.task) : SquareTerminal
          const shown = opened.has(id)
          const name = g.id === null ? names[s.client] : (g.task?.title ?? t('running.nowCommand'))
          return (
            <div role="rowgroup" key={id} data-open={shown}>
              <div role="row">
                <span role="cell">
                  <button className="rnUnfold" aria-expanded={shown} onClick={() => toggle(id)}>
                    <ChevronRight />
                    {g.id === null ? <Logo index={clients.indexOf(s.client)} /> : <Icon />}
                    <span className="cut" title={name}>
                      {name}
                    </span>
                    {g.sum.count > 1 && <small>{g.sum.count}</small>}
                  </button>
                  {g.task && canStop(g.task) && <StopTask session={s.id} task={g.task} sum={g.sum} />}
                </span>
                <Figures sum={g.sum} />
              </div>
              {shown &&
                g.list.map(({ p, depth }) => (
                  <div role="row" key={p.pid} data-one title={p.command}>
                    <span role="cell" style={{ paddingLeft: 24 + Math.min(depth, 4) * 12 }}>
                      <code className="cut">{p.command}</code>
                      <small>{p.pid}</small>
                    </span>
                    <Figures sum={sumOf([p])} />
                  </div>
                ))}
              {shown && g.task && (
                <button
                  className="link rnUseMore"
                  onClick={() => open({ pane: 'task', session: s.id, id: g.task!.id })}
                >
                  {t('running.details')}
                </button>
              )}
            </div>
          )
        })}
        <div role="row" data-sum>
          <span role="cell">{t('running.processes', { count: all.count })}</span>
          <Figures sum={all} />
        </div>
      </div>
      <small>{t('running.countedOnce')}</small>
    </Part>
  )
}
