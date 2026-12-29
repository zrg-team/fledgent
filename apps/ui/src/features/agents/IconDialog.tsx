import { part } from '../../lib/part'

/** The editor for the icon of a project. Nobody needs it before they want to change one. */
export const IconDialog = part(() => import('./IconEditor').then((m) => m.IconEditor))
