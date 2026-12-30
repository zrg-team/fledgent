import { useId } from 'react'

const symbols = [
  'M0 1h18v13H0z M0 5h18M6 18h6m-3-4v4',
  'M0 1h18v6H0zM0 11h18v6H0zM4 4h1m-1 10h1',
  'M1 4a8 3 0 1 0 16 0 8 3 0 1 0-16 0v10a8 3 0 0 0 16 0V4M1 9a8 3 0 0 0 16 0',
  'M4 15a4 4 0 0 1-1-8 6 6 0 0 1 12 0 4 4 0 0 1 0 8z',
]
const boxes = [
  [28, 74, 62, 32, 'start'],
  [128, 26, 66, 32, ''],
  [128, 122, 66, 32, ''],
  [230, 74, 62, 32, 'end'],
] as const
const wires = [
  'M90 90h14q8 0 8-8V50q0-8 8-8h8',
  'M90 90h14q8 0 8 8v32q0 8 8 8h8',
  'M194 42h10q8 0 8 8v32q0 8 8 8h10',
  'M194 138h10q8 0 8-8V98q0-8 8-8h10',
]

/** A diagram draws itself, and then something runs along its lines. */
export function FlowCover() {
  const grid = useId()
  return (
    <svg viewBox="0 0 320 180" className="scene flowScene">
      <pattern id={grid} width="16" height="16" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="1" />
      </pattern>
      <rect width="320" height="180" fill={`url(#${grid})`} className="dots" />
      {wires.map((d) => (
        <g key={d}>
          <path d={d} pathLength="1" className="wire" />
          <path d={d} pathLength="1" className="run" />
        </g>
      ))}
      <path
        d="M120 38l6 4-6 4M120 134l6 4-6 4M222 86l6 4-6 4"
        stroke="#a8cbff"
        fill="none"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {boxes.map(([x, y, w, h, kind], i) => (
        <g key={i} className={'box ' + kind}>
          <rect x={x} y={y} width={w} height={h} rx={kind ? 16 : 7} />
          <path
            d={symbols[i]}
            transform={`translate(${x + 10} ${y + 7})`}
            fill="none"
            stroke={kind ? '#1d2740' : '#a8cbff'}
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <rect x={x + 34} y={y + 11} width="20" height="4" rx="2" className="ink" />
          <rect x={x + 34} y={y + 18} width="14" height="3" rx="1.5" className="ink soft" />
        </g>
      ))}
    </svg>
  )
}
