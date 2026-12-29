import { clients, type LiveLoad, type LiveProcess } from '@fledgent/contracts'
import { ArrowLeft, ChevronRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Logo } from '../../../components/Logo'
import { useI18n } from '../../../i18n/I18nProvider'
import { titleOf, type Session } from '../model'
import type { Open } from '../nodes'
import { StepLine } from '../StepLine'
import { sumOf } from '../resources'

/** A part of the details: its name, and its figure at the right. */
export function Part({
  name,
  value,
  children,
}: {
  name: string
  value?: ReactNode
  children: ReactNode
}) {
  return (
    <section>
      <h3 className="rnPart">
        {name}
        {value && <span>{value}</span>}
      </h3>
      {children}
    </section>
  )
}

/** The way back to the session that something belongs to. */
export function OfSession({ s, open }: { s: Session; open: Open }) {
  const { t } = useI18n()
  return (
    <button className="rnBack" onClick={() => open({ pane: 'session', id: s.id })}>
      <ArrowLeft />
      <Logo index={clients.indexOf(s.client)} />
      <span className="cut">{titleOf(s) ?? t('running.untitled')}</span>
    </button>
  )
}

export function Steps({ list }: { list: Session['steps'] }) {
  return (
    <div className="rnSteps">
      {list.map((x) => (
        <StepLine key={x.at + x.label} step={x} />
      ))}
    </div>
  )
}

/** One line that leads to something else. */
export function LeadRow({
  icon: Icon,
  name,
  about,
  act,
}: {
  icon?: LucideIcon
  name: ReactNode
  about?: ReactNode
  act: () => void
}) {
  return (
    <li>
      <button onClick={act}>
        {Icon && <Icon />}
        <span className="cut">{name}</span>
        {about && <small>{about}</small>}
        <ChevronRight />
      </button>
    </li>
  )
}

/** The programs behind one thing, each below the one that has started it. */
export function Programs({ list }: { list: { p: LiveProcess; depth: number }[] }) {
  const { t } = useI18n()
  return (
    <div className="rnUse" role="table">
      <UseHead />
      {list.map(({ p, depth }) => (
        <div role="row" key={p.pid} title={p.command}>
          <span role="cell" style={{ paddingLeft: 12 + depth * 14 }}>
            <code className="cut">{p.command}</code>
            <small>{p.pid}</small>
          </span>
          <Figures sum={sumOf([p])} />
        </div>
      ))}
      {list.length > 1 && (
        <div role="row" data-sum>
          <span role="cell">{t('running.processes', { count: list.length })}</span>
          <Figures sum={sumOf(list.map((x) => x.p))} />
        </div>
      )}
    </div>
  )
}
export function UseHead() {
  const { t } = useI18n()
  return (
    <div role="row" data-head>
      <span role="columnheader" />
      <span role="columnheader">{t('running.threads')}</span>
      <span role="columnheader">{t('running.cpu')}</span>
      <span role="columnheader">{t('running.memory')}</span>
    </div>
  )
}
export function Figures({ sum }: { sum: LiveLoad }) {
  const { fmt } = useI18n()
  return (
    <>
      <span role="cell">{fmt.number(sum.threads)}</span>
      <span role="cell">{fmt.percent(sum.cpu / 100)}</span>
      <span role="cell">{fmt.bytes(sum.memory)}</span>
    </>
  )
}
