import { part } from '../../lib/part'
import { terminal } from '../../services/api'
import { nameOfSource, type Source } from './source'

/** What a command in the background writes. It is drawn like a terminal, so it comes with one. */
export const Output = part(() => import('./OutputScreen').then((m) => m.OutputScreen))

/** What a command of a session has written. */
export const outputOf = (of: Source) => ({
  about: nameOfSource(of),
  read: (from: number) => terminal.view({ ...of, from }),
})
