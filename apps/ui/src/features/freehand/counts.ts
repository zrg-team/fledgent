import { clientFacts, type Client, type View } from '@fledgent/contracts'
import { toolCount } from '../../lib/toolCount'

const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0)
const named = (list: readonly { names: readonly string[] }[]) => sum(list.map((x) => x.names.length))

/**
 * The tools a client would offer its model on its own, and those left in a Fledgent session.
 * Every MCP tool moves to Bash, so another server only raises the first number.
 */
export function countTools(a: View, client: Client) {
  const { replaced, kept } = clientFacts[client].freehand
  const on = a.freehand?.routes?.filter((r) => r.enabled) ?? []
  const moved = named(replaced),
    stays = named(kept),
    mcp = sum(on.map((r) => toolCount(r) ?? 0))
  return {
    replaced: moved,
    kept: stays,
    builtin: moved + stays,
    mcp,
    before: moved + stays + mcp,
    after: 1 + stays,
    /** Servers that are on but have not told how many tools they have. */
    unknown: on.filter((r) => toolCount(r) === undefined),
  }
}
