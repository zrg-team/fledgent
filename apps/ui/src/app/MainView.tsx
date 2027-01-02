import { projectHost } from '../services/host'
import type { ReactNode, Ref } from 'react'
import { DetailsFrame } from '../components/details/Beside'
import { Projects } from '../features/projects/Projects'
import { part } from '../lib/part'
import type { Ctx, MainPage } from './context'
import { PageFrame } from './PageFrame'
import { Welcome } from './Welcome'

/** Its pictures alone are as large as all other pages. */
const Apps = part(() => import('../features/apps/Apps').then((m) => m.Apps), 'apps')
const Terminals = part(
  () => import('../features/terminals/Terminals').then((m) => m.Terminals),
  'terminals',
)
const AppSettings = part(
  () => import('../features/settings/AppSettings').then((m) => m.AppSettings),
  'appSettings',
)
const Productivity = part(
  () => import('../features/productivity/Productivity').then((m) => m.Productivity),
  'machineProductivity',
)
const Costs = part(() => import('../features/costs/Costs').then((m) => m.Costs), 'machineCosts')
const MachineMemory = part(
  () => import('../features/memory/MachineMemory').then((m) => m.MachineMemory),
  'machineMemory',
)
const Storage = part(
  () => import('../features/storage/Storage').then((m) => m.Storage),
  'machineStorage',
)

/** A page of the main menu. */
export function MainView({
  ctx,
  page,
  ready,
  error,
  open,
  add,
  ref,
}: {
  ctx: Ctx
  page: MainPage
  /** The first answer has arrived, so an empty list means that there is no agent. */
  ready: boolean
  error: ReactNode
  open: (id: string) => void
  add: () => void
  ref: Ref<HTMLElement>
}) {
  const { agents } = ctx.db
  if (!projectHost && page === 'projects' && ready && !agents.length && !ctx.db.unreadable?.length)
    return (
      <main className="welcome">
        {error}
        <Welcome create={add} choose={() => ctx.go('apps')} />
      </main>
    )
  // A terminal takes all the room there is, and scrolls by itself.
  if (page === 'terminals')
    return (
      <main className="tmMain">
        {error}
        <Terminals ctx={ctx} add={add} />
      </main>
    )
  // The graph takes all the room there is, and the list beside it scrolls by itself.
  if (page === 'machineMemory')
    return (
      <main className="tmMain">
        {error}
        <DetailsFrame>
          <MachineMemory ctx={ctx} />
        </DetailsFrame>
      </main>
    )
  return (
    <DetailsFrame key={page}>
      <PageFrame ref={ref}>
        {error}
        {page === 'projects' && <Projects ctx={ctx} ready={ready} add={add} />}
        {page === 'apps' && <Apps ctx={ctx} open={open} />}
        {page === 'machineProductivity' && <Productivity ctx={ctx} />}
        {page === 'machineCosts' && <Costs ctx={ctx} />}
        {page === 'machineStorage' && <Storage ctx={ctx} />}
        {page === 'appSettings' && <AppSettings ctx={ctx} />}
      </PageFrame>
    </DetailsFrame>
  )
}
