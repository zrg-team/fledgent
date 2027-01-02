import { loadsOnDemand } from '@fledgent/contracts'
import { Check, ChevronRight, Info } from 'lucide-react'
import { translateText } from '@fledgent/i18n'
import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { Fact, PageBar } from '../../components/PageBar'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { kitOf } from '../../lib/kit'
import { refuses, supplyOf } from '../../lib/ways'
import { countTools } from '../freehand/counts'
import type { Half } from '../freehand/nodes'
import { progressOf } from '../overview/progress'
import { asks, useMessages, waits } from '../messages/store'
import { useFiles } from '../tasks/store'
import { DemandArt, FreehandArt, TalkArt, TasksArt } from './art'
import { countOn, useFeatures, type Feature } from './useFeatures'

/** The optional parts of a project: what each one does, its switch, and the way to its page. */
export function Features({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const all = useFeatures(ctx)
  return (
    <div className="page">
      <PageBar facts={<Fact>{t('features.count', countOn(all))}</Fact>} />
      <div className="features">
        {all.map((feature) => {
          const Card = cards[feature.id]
          return <Card key={feature.id} ctx={ctx} feature={feature} />
        })}
      </div>
    </div>
  )
}

type CardProps = { ctx: Ctx; feature: Feature }
const cards = {
  onDemand: DemandCard,
  freehand: FreehandCard,
  tasks: TasksCard,
  messages: MessagesCard,
} satisfies Record<Feature['id'], (props: CardProps) => ReactNode>

function DemandCard({ ctx, feature }: CardProps) {
  const { t, fmt } = useI18n()
  // The numbers on a card are those of one client.
  const { a, client } = ctx
  const { servers, skills } = supplyOf(a, kitOf(a), client)
  const now = (n: typeof servers) => (loadsOnDemand(a) ? n.demand : n.client + n.given),
    counts = [
      ['features.servers', now(servers)],
      ['features.skills', now(skills)],
    ] as const,
    some = counts.filter(([, count]) => count),
    parts = (some.length ? some : counts).map(([text, count]) => t(text, { count }))
  return (
    <Card
      feature={feature}
      art={<DemandArt />}
      fact={
        names[client] +
        ' · ' +
        t(loadsOnDemand(a) ? 'features.whenNeeded' : 'features.atStart', { what: fmt.list(parts) })
      }
      warn={
        servers.bound
          ? t('demand.some', { count: servers.bound })
          : !!feature.on && refuses(a, client) && t('demand.refuses', { client: names[client] })
      }
    >
      <Open name={t('features.openMap')} go={() => ctx.go('free', 'supplies' satisfies Half)} />
    </Card>
  )
}

function FreehandCard({ ctx, feature }: CardProps) {
  const { t } = useI18n()
  const { client } = ctx,
    { before, after } = countTools(client)
  return (
    <Card
      feature={feature}
      art={<FreehandArt />}
      fact={names[client] + ' · ' + t('freehand.becomes', { before, after })}
      warn={!!feature.on && !!ctx.a.freehand?.issue && translateText(ctx.a.freehand.issue, t)}
    >
      <Open name={t('features.openMap')} go={() => ctx.go('free', 'builtin' satisfies Half)} />
    </Card>
  )
}

function TasksCard({ ctx, feature }: CardProps) {
  const { t } = useI18n()
  const tasks = useFiles(ctx.a.id, 'tasks')
  const { done, total } = progressOf(tasks.items, tasks.columns)
  return (
    <Card
      feature={feature}
      art={<TasksArt />}
      fact={
        feature.on
          ? total
            ? t('overview.completed', { done, total })
            : t(tasks.loaded ? 'overview.noTasks' : 'tasks.readingTasks')
          : t('tasks.oneMarkdownFilePerTask')
      }
    >
      {feature.on && <Open name={t('features.openTasks')} go={() => ctx.go('tasks')} />}
    </Card>
  )
}

function MessagesCard({ ctx, feature }: CardProps) {
  const { t } = useI18n()
  const { list } = useMessages(ctx.a.id)
  const waiting = list.filter(waits).length,
    full = new Set(list.filter(asks).map((m) => m.from.terminal)).size
  return (
    <Card
      feature={feature}
      art={<TalkArt />}
      fact={
        list.length
          ? [
              t('messages.count', { count: list.length }),
              waiting && t('messages.waiting', { count: waiting }),
            ]
              .filter(Boolean)
              .join(' · ')
          : t('messages.none')
      }
      warn={full > 0 && t('messages.atLimit', { count: full })}
    >
      <Open name={t('messages.open')} go={() => ctx.go('messages')} />
    </Card>
  )
}

function Open({ name, go }: { name: string; go: () => void }) {
  return (
    <button className="btn" onClick={go}>
      {name}
      <ChevronRight />
    </button>
  )
}

function Card({
  feature: { icon: Icon, name, about, points, on, busy, problem, set },
  art,
  fact,
  warn,
  children,
}: {
  feature: Feature
  art: ReactNode
  /** What it means for this project, in numbers. */
  fact: string
  /** What does not work while it is off. */
  warn?: string | false
  children: ReactNode
}) {
  const { t } = useI18n()
  return (
    <section className="card feature" data-on={on || undefined} aria-label={name}>
      <div className="featureArt" aria-hidden="true">
        {art}
      </div>
      <header>
        <Icon />
        <h2>{name}</h2>
        <Toggle
          label={name}
          on={!!on}
          disabled={busy || (on === undefined && !problem)}
          flip={() => set(!on)}
        />
      </header>
      <p>{about}</p>
      {points && (
        <ul className="featurePoints">
          {points.good.map((text) => (
            <li key={text}>
              <Check aria-label={t('features.good')} />
              {text}
            </li>
          ))}
          {points.limits.map((text) => (
            <li key={text} data-limit>
              <Info aria-label={t('features.limit')} />
              {text}
            </li>
          ))}
        </ul>
      )}
      <footer>
        <small data-asks={!!(problem || warn) || undefined} role={problem ? 'alert' : undefined}>
          {problem || warn || fact}
        </small>
        {children}
      </footer>
    </section>
  )
}
