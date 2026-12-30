const cards = [
  [16, 18],
  [16, 70],
  [16, 122],
  [246, 18],
  [246, 70],
  [246, 122],
] as const

/** Sources on both sides feed one written answer. */
export function SourcesCover() {
  return (
    <svg viewBox="0 0 320 180" className="scene sourceScene" aria-hidden="true">
      {cards.map(([x, y], i) => {
        const left = x < 100
        const from = left ? x + 58 : x,
          to = left ? 106 : 214,
          mid = 57 + (i % 3) * 38
        return (
          <g key={i}>
            <path
              className="thread"
              pathLength="1"
              style={{ animationDelay: i * 0.23 - 3.6 + 's' }}
              d={`M${from} ${y + 20}C${(from + to) / 2} ${y + 20} ${(from + to) / 2} ${mid} ${to} ${mid}`}
            />
            <g className="source">
              <rect x={x} y={y} width="58" height="40" rx="6" />
              <circle cx={x + 11} cy={y + 12.5} r="7" className={'mark m' + (i % 3)} />
              <text
                x={x + 11}
                y={y + 15.2}
                fontSize="9"
                fill="#fff"
                fontWeight="700"
                textAnchor="middle"
              >
                {i + 1}
              </text>
              <rect x={x + 20} y={y + 10} width="29" height="4" rx="2" className="ink" />
              <rect x={x + 7} y={y + 22} width="42" height="3.5" rx="1.7" className="ink soft" />
              <rect x={x + 7} y={y + 29} width="30" height="3.5" rx="1.7" className="ink soft" />
            </g>
          </g>
        )
      })}
      <rect x="106" y="14" width="108" height="152" rx="8" className="answer" />
      <rect x="120" y="29" width="66" height="8" rx="2.5" fill="#23323a" />
      <path d="M194 14h11v22l-5.5-4-5.5 4z" fill="#e85c43" />
      <g className="lines">
        {[46, 55, 64, 73, 84, 93, 102, 111, 123, 132, 141, 150].map((y, i) => (
          <g key={y}>
            <rect
              x="120"
              y={y}
              width={[74, 80, 70, 40, 80, 76, 66, 43, 78, 69, 74, 41][i]}
              height="4"
              rx="2"
              fill="#b9b2a4"
            />
            {i % 4 === 3 &&
              [0, 3].map((side) => (
                <g key={side}>
                  <circle
                    cx={173 + side * 5}
                    cy={y + 2}
                    r="6"
                    className={'mark m' + Math.floor(i / 4)}
                  />
                  <text
                    x={173 + side * 5}
                    y={y + 5}
                    fontSize="8.5"
                    textAnchor="middle"
                    fontWeight="700"
                    fill="white"
                  >
                    {side + Math.floor(i / 4) + 1}
                  </text>
                </g>
              ))}
          </g>
        ))}
      </g>
    </svg>
  )
}
