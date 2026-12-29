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
  return (
    <svg viewBox="0 0 320 180" className="scene flowScene">
      <pattern id="flowDots" width="16" height="16" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="1" />
      </pattern>
      <rect width="320" height="180" fill="url(#flowDots)" className="dots" />
      {wires.map((d) => (
        <g key={d}>
          <path d={d} pathLength="1" className="wire" />
          <path d={d} pathLength="1" className="run" />
        </g>
      ))}
      {boxes.map(([x, y, w, h, kind], i) => (
        <g key={i} className={'box ' + kind}>
          <rect x={x} y={y} width={w} height={h} rx={kind ? 16 : 7} />
          <rect x={x + 14} y={y + 10} width={w - 28} height="4.5" rx="2.2" className="ink" />
          <rect x={x + 20} y={y + 18} width={w - 40} height="4" rx="2" className="ink soft" />
        </g>
      ))}
    </svg>
  )
}
