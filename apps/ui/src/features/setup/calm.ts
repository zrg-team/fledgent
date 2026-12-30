/** Whoever asks for less motion gets the results at once, without flights and typing. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** Waits until something can be read. That takes as long without motion. */
export const hold = (ms: number) => new Promise<void>((go) => setTimeout(go, ms))
/** Waits for a part of the show. */
export const beat = (ms: number) =>
  new Promise<void>((go) => setTimeout(go, calm() ? Math.min(ms, 60) : ms))
