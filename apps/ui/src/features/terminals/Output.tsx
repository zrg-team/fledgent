import { part } from '../../lib/part'

/** What a command in the background writes. It is drawn like a terminal, so it comes with one. */
export const Output = part(() => import('./OutputScreen').then((m) => m.OutputScreen))
