import type { AgentTerminal, ElsewhereSession } from '@fledgent/contracts'
import { keyOf, nameOf, titleOf, type Owner, type Spot } from './model'

/** What shows a session or a part of its work. */
type Shows = { look: (spot: Spot) => void; choose: (id: string) => void }

/** A session in a terminal of the app, for the parts of its work. */
export const ownerHere = ({ look, choose }: Shows, x: AgentTerminal): Owner => ({
  ...{ client: x.client, key: x.resume, agent: x.agent, name: nameOf(x), look: x.look },
  show: (id) => (id ? look({ kind: 'task', terminal: x.id, id }) : choose(x.id)),
})
/** The same for a session of another window. */
export const ownerOutside = ({ look }: Pick<Shows, 'look'>, x: ElsewhereSession): Owner => ({
  ...{ client: x.client, key: x.key, agent: x.agent, name: titleOf(x), look: x.look },
  show: (task) => look({ kind: 'outside', name: keyOf(x), task }),
})
