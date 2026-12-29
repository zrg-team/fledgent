import type { MarketSkill, SkillSource } from '@fledgent/contracts'
import { clients } from '@fledgent/contracts'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import type { ShelfPart } from '../../components/shelf/ShelfHead'
import { kitOf } from '../../lib/kit'
import { useWanted } from '../../lib/wanted'
import { Discover } from './Discover'
import { Mine } from './Mine'
import type { Place } from './Target'
import { keyOfPick } from './useMarket'

/** Look after the installed skills, and find and install more. The MCP page works the same way. */
export function Skills({ ctx }: { ctx: Ctx }) {
  const { a, send } = ctx
  const kit = kitOf(a)
  const [part, turn] = useState<ShelfPart>(ctx.tab === 'discover' ? 'discover' : 'installed'),
    /** The installed skill whose details are open. */
    [chosen, choose] = useState<string>(),
    [opened, open] = useState<SkillSource>(),
    [installing, mark] = useState(''),
    [place, changePlace] = useState<Place>(() => {
      const here = clients.filter((c) => a.available?.[c])
      return { clients: here.length ? here : [a.client], scope: 'repo' }
    })

  const show = (next: ShelfPart, skill?: string) => {
    turn(next)
    choose(skill)
  }
  useWanted('skill', (id) => show('installed', id))

  const install = (from: SkillSource, risk = false) =>
    send({ op: 'installSkill', from, ...place, ...(risk && { risk }) })
  /** One click. When it does not work, the details show why and what can be done. */
  async function quick(s: MarketSkill) {
    const from = { registry: s.registry, id: s.id }
    mark(keyOfPick(s))
    const done = await install(from)
    mark('')
    if (!done) open(from)
  }
  return (
    <div className="page">
      {part === 'discover' ? (
        <Discover
          ctx={ctx}
          kit={kit}
          show={show}
          place={place}
          changePlace={changePlace}
          installing={installing}
          quick={quick}
          install={install}
          opened={opened}
          open={open}
        />
      ) : (
        <Mine ctx={ctx} kit={kit} show={show} chosen={chosen} open={choose} />
      )}
    </div>
  )
}
