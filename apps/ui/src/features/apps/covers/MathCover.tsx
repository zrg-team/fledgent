const turns = 2
const sine = Array.from({ length: 121 }, (_, i) => {
  const part = i / 120
  return `${i ? 'L' : 'M'}${(134 + part * 168).toFixed(1)} ${(90 - 44 * Math.sin(part * Math.PI * 2 * turns)).toFixed(1)}`
}).join('')

/** A point runs around a circle and draws a sine wave: the picture that explains it. */
export function MathCover() {
  return (
    <svg viewBox="0 0 320 180" className="scene mathScene">
      <g className="grid">
        {Array.from({ length: 11 }, (_, i) => (
          <path key={i} d={`M${20 + i * 28} 14v152`} />
        ))}
        {Array.from({ length: 6 }, (_, i) => (
          <path key={i} d={`M12 ${20 + i * 28}h296`} />
        ))}
      </g>
      <path className="axis" d="M14 90h292M70 30v120M134 34v112" />
      <circle cx="70" cy="90" r="44" className="orbit" />
      <g className="arm">
        <path d="M70 90h44" />
        <circle cx="114" cy="90" r="5" />
      </g>
      <path className="curve faint" d={sine} />
      <path className="curve" d={sine} pathLength="1" />
      <g className="tracer">
        <circle cx="134" cy="90" r="5" />
      </g>
    </svg>
  )
}
