const bars = [30, 42, 38, 54, 49, 68, 61, 80, 92]
const x = (i: number) => 58 + i * 25

/** Bars grow, a line follows, and one value is pointed out. */
export function ChartCover() {
  const line = bars.map((h, i) => `${i ? 'L' : 'M'}${x(i) + 8} ${138 - h * 1.02 - 9}`).join('')
  return (
    <svg viewBox="0 0 320 180" className="scene chartScene" aria-hidden="true">
      <rect x="30" y="14" width="260" height="152" rx="9" className="sheet" />
      <path d="M46 78h228M46 108h228" className="rule" />
      <path d="M46 138h228" className="base" />
      <g fill="#e7f4ee" fontWeight="650">
        <text x="48" y="48" fontSize="22">
          +15%
        </text>
        <path d="M117 47l12-12m-10 0h10v10" fill="none" stroke="#79e2c1" strokeWidth="2.5" />
        <path d="M49 56h52m-52 6h35" stroke="#a0beb7" strokeWidth="2.5" />
      </g>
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
        <rect x="205" y="26" width="38" height="18" rx="5" />
        <text x="224" y="39" fill="#0b2a22" textAnchor="middle" fontSize="11" fontWeight="700">
          92
        </text>
        <circle cx="266" cy="35" r="4.4" fill="#ffcf6b" stroke="#14201f" strokeWidth="1.5" />
      </g>
      <g className="ticks">
        {bars.map((_, i) => (
          <rect key={i} x={x(i) + 2} y="146" width="12" height="3.5" rx="1.7" />
        ))}
      </g>
    </svg>
  )
}
