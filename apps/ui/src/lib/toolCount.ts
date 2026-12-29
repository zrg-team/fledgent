import { builtins, type Route } from '@fledgent/contracts'

const single = new Set<string>(builtins.map((x) => x.tool))

/** How many tools a server has, or nothing while it has not been asked. */
export const toolCount = (r: Route) => (single.has(r.tool ?? '') ? 1 : r.tools?.length)
