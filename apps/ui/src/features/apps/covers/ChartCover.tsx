const bars = [30, 42, 38, 54, 49, 68, 61, 80, 92]
const x = (i: number) => 58 + i * 25

/** Bars grow, a line follows, and one value is pointed out. */
export function ChartCover() {
  const line = bars.map((h, i) => `${i ? 'L' : 'M'}${x(i) + 8} ${138 - h * 1.02 - 9}`).join('')
  return (
    <svg viewBox="0 0 320 180" className="scene chartScene">
      <rect x="30" y="14" width="260" height="152" rx="9" className="sheet" />
      <path d="M46 48h228M46 78h228M46 108h228" className="rule" />
      <path d="M46 138h228" className="base" />
      <g className="columns">
        {bars.map((h, i) => (
          <rect
            key={i}
            x={x(i)}
            y={138 - h}
            width="16"
            height={h}
            rx="2.5"
            className={i === bars.length - 1 ? 'top' : ''}
          />
        ))}
      </g>
      <path d={line} pathLength="1" className="trendLine" />
      <g className="label">
        <rect x="224" y="20" width="44" height="17" rx="5" />
        <rect x="231" y="26.5" width="30" height="4" rx="2" fill="#0b2a22" />
      </g>
      <g className="ticks">
        {bars.map((_, i) => (
          <rect key={i} x={x(i) + 2} y="146" width="12" height="3.5" rx="1.7" />
        ))}
      </g>
    </svg>
  )
}
