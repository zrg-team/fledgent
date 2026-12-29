export type Sign = 'waiting' | 'working' | 'on' | 'off'

/**
 * Three bars that go up and down, as a strip of pictures of 11 by 10 with some room between them. The
 * strip only moves on, so nothing is drawn again. Three bars that move alone cost three times as much.
 */
const pictures = 12
const strip = Array.from({ length: pictures }, (_, i) =>
  [0, 0.4, 0.72].map((ahead, bar) => {
    const high = (6.75 - 3.25 * Math.cos(2 * Math.PI * (i / pictures + ahead))).toFixed(1)
    return `M${bar * 4} ${i * 12 + 10}v-${high}h3v${high}z`
  }),
)
  .flat()
  .join('')

/** How something that lives is doing: it waits for the user, it works, or it is only there. */
export function Signal({ state }: { state: Sign }) {
  if (state !== 'working') return <i className="dot" data-s={state} aria-hidden="true" />
  return (
    <span className="beat" aria-hidden="true">
      <svg viewBox={`0 0 11 ${pictures * 12}`}>
        <path d={strip} />
      </svg>
    </span>
  )
}
