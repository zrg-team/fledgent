import { part } from '../lib/part'

const file = () => import('./TerminalScreen')

/**
 * A terminal of the service. The library that draws it is as large as the rest of the page. Making the
 * first one takes longer than the whole page of sessions, so it is made when somebody points at that.
 */
export const Terminal = part(
  () => file().then((m) => m.TerminalScreen),
  ['agentTerminals', 'terminals'],
  () => file().then((m) => m.prepare()),
)
