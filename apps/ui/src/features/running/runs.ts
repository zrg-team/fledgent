import type { LiveContainer } from '@fledgent/contracts'

/** Apart from the rest about containers, because the Overview needs only this for the first picture. */
export const runs = ({ state }: LiveContainer) =>
  state === 'running' || state === 'paused' || state === 'restarting'
