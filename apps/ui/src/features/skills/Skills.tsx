import type { SkillSource } from '@fledgent/contracts'
import { clients } from '@fledgent/contracts'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import type { ShelfPart } from '../../components/shelf/ShelfHead'
import { kitOf } from '../../lib/kit'
import { useWanted } from '../../lib/wanted'
import { Discover } from './Discover'
import { Mine } from './Mine'
import type { Place } from './Target'

/** Look after the installed skills, and find and install more. The MCP page works the same way. */
export function Skills({ ctx }: { ctx: Ctx }) {
  const { a, send } = ctx
  const kit = kitOf(a)
  const [part, turn] = useState<ShelfPart>(ctx.tab === 'discover' ? 'discover' : 'installed'),
    /** The installed skill whose details are open. */
    [chosen, choose] = useState<string>(),
    [opened, open] = useState<SkillSource>(),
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
  return (
    <div className="page">
      {part === 'discover' ? (
        <Discover
          ctx={ctx}
          kit={kit}
          show={show}
          place={place}
          changePlace={changePlace}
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
