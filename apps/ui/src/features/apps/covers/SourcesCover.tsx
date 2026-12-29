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
    <svg viewBox="0 0 320 180" className="scene sourceScene">
      {cards.map(([x, y], i) => {
        const left = x < 100
        const from = left ? x + 58 : x,
          to = left ? 106 : 214,
          mid = 38 + i * 9 + (left ? 14 : -10)
        return (
          <g key={i}>
            <path
              className="thread"
              pathLength="1"
              style={{ animationDelay: i * 0.35 + 's' }}
              d={`M${from} ${y + 20}C${(from + to) / 2} ${y + 20} ${(from + to) / 2} ${mid + 30} ${to} ${mid + 30}`}
            />
            <g className="source" style={{ animationDelay: i * 0.35 + 's' }}>
              <rect x={x} y={y} width="58" height="40" rx="6" />
              <circle cx={x + 11} cy={y + 12} r="4.5" className={'mark m' + (i % 3)} />
              <rect x={x + 20} y={y + 10} width="29" height="4" rx="2" className="ink" />
              <rect x={x + 7} y={y + 22} width="42" height="3.5" rx="1.7" className="ink soft" />
              <rect x={x + 7} y={y + 29} width="30" height="3.5" rx="1.7" className="ink soft" />
            </g>
          </g>
        )
      })}
      <rect x="106" y="14" width="108" height="152" rx="8" className="answer" />
      <rect x="120" y="29" width="66" height="8" rx="2.5" fill="#23323a" />
      <g className="lines">
        {[48, 58, 68, 78, 96, 106, 116, 126, 142, 151].map((y, i) => (
          <g key={y}>
            <rect
              x="120"
              y={y}
              width={[74, 80, 70, 44, 80, 76, 66, 52, 78, 40][i]}
              height="4"
              rx="2"
              fill="#b9b2a4"
            />
            {(i % 4 === 3 || i === 9) && (
              <circle cx={[0, 0, 0, 172, 0, 0, 0, 180, 0, 168][i]} cy={y + 2} r="3.6" fill="#2f9c82" />
            )}
          </g>
        ))}
      </g>
    </svg>
  )
}
