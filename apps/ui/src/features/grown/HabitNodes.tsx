import { clients, type Client } from '@fledgent/contracts'
import { Check, ClipboardCheck, FilePenLine, ListChecks, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { cameFrom } from '../../lib/skills'
import type { Open } from './model'
import { Parts } from './Parts'
import { Pill, Stop } from './Rail'

/** What has grown besides skills. Every session gets it, so there is no test on its way. */
export function HabitNodes({ ctx, port, open }: { ctx: Ctx; port: Port; open: Open }) {
  const { t } = useI18n()
  const { rules, checks, automatic } = ctx.a.policy,
    commands = [...checks, ...automatic],
    waiting = ctx.a.pending.length
  if (!rules.length && !commands.length && !waiting) return null
  const from = (list: { sessions: string[] }[]) =>
    clients.filter((c) => list.some((x) => cameFrom(x.sessions, c)))
  const sessions = (list: { sessions: string[] }[]) => new Set(list.flatMap((x) => x.sessions)).size
  const has = (count: number) => (
    <Pill tone="good" mark={<Check />}>
      {count}
    </Pill>
  )
  return (
    <section className="node wayCard" data-move="habits">
      {(!!rules.length || !!waiting) && (
        <Row
          icon={ListChecks}
          name={t('grown.conventions')}
          clients={from([...rules, ...ctx.a.pending])}
          port={port('rules', rules.length ? 'agent' : 'agent~')}
          open={() => open({ pane: 'rules' })}
          first={
            waiting ? (
              <Stop at="now">
                <Pill tone="ask" mark={<FilePenLine />}>
                  {waiting}
                  <i> {t('way.waitWord', { count: waiting })}</i>
                </Pill>
              </Stop>
            ) : (
              <Stop at="done" below={t('common.sessions', { count: sessions(rules) })} />
            )
          }
          last={rules.length ? <Stop at="now">{has(rules.length)}</Stop> : <Stop at="ahead" />}
          through={!!rules.length}
        />
      )}
      {!!commands.length && (
        <Row
          icon={ClipboardCheck}
          name={t('map.checkCommands')}
          clients={from(commands)}
          port={port('commands', 'agent')}
          open={() => open({ pane: 'commands' })}
          first={<Stop at="done" below={t('common.sessions', { count: sessions(commands) })} />}
          last={<Stop at="now">{has(commands.length)}</Stop>}
          through
        />
      )}
    </section>
  )
}

function Row({
  icon: Icon,
  name,
  clients: from,
  port,
  open,
  first,
  last,
  through,
}: {
  icon: LucideIcon
  name: string
  clients: Client[]
  port: ReturnType<Port>
  open: () => void
  first: ReactNode
  last: ReactNode
  /** Some of it is in the project already. */
  through: boolean
}) {
  const { t } = useI18n()
  return (
    <div className="nodeRow wayRow" {...port}>
      <button className="wayOpen" aria-label={name} onClick={open} />
      <Icon />
      <span className="wayName">
        <b className="cut">{name}</b>
        <Parts of={[t('way.every'), from.map((c) => names[c]).join(', ')]} />
      </span>
      <span className="rail" data-s={through ? 'added' : 'asks'}>
        {first}
        <span className="stop" data-at={through ? 'done' : 'ahead'} />
        {last}
      </span>
    </div>
  )
}
