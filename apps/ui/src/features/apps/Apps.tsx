import { appOf } from '@fledgent/contracts'
import { useEffect, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { projectHost } from '../../services/host'
import { AppPage } from './AppPage'
import { Gallery, type Search } from './Gallery'

/** Ready-made agents for one kind of work each: all of them, or one with everything about it. */
export function Apps({ ctx, open }: { ctx: Ctx; open: (id: string) => void }) {
  const app = appOf(ctx.tab)
  // Going back leads to the same place in the gallery.
  const [search, change] = useState<Search>({ query: '', group: 'all' }),
    last = useRef<string>(undefined)
  useEffect(() => {
    if (app) last.current = app.id
  }, [app])
  return app ? (
    <AppPage key={app.id} ctx={ctx} app={app} openAgent={open} />
  ) : (
    <Gallery
      agents={ctx.db.agents}
      search={search}
      change={change}
      last={last.current}
      open={(id) =>
        projectHost?.clientSetup?.installed ? ctx.installClient({ app: id }) : ctx.go('apps', id)
      }
    />
  )
}
