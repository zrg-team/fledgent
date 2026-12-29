import { part } from '../lib/part'

/** A terminal of the service. The library that draws it is as large as the rest of the page. */
export const Terminal = part(() => import('./TerminalScreen').then((m) => m.TerminalScreen))
