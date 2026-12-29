const icons = [
  'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  'M12 20S4 15 4 9.5A4.2 4.2 0 0 1 12 7.5a4.2 4.2 0 0 1 8 2C20 15 12 20 12 20z',
  'M4 7h16v11H4zM4 8l8 6 8-6',
  'M12 4a5 5 0 0 1 5 5v4l2 3H5l2-3V9a5 5 0 0 1 5-5zM10 19h4',
  'M13 3L5 14h6l-1 7 9-12h-7z',
  'M7 17a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.5-1 4.5 4.5 0 0 1 .5 9z',
  'M12 4l2.4 5 5.6.7-4 3.9 1 5.4-5-2.7-5 2.7 1-5.4-4-3.9 5.6-.7z',
  'M5 5h14v14H5zM5 15l4-4 4 4 3-3 3 3',
]

/** A set of icons in one style. Each one is drawn with a single line. */
export function IconsCover() {
  return (
    <svg viewBox="0 0 320 180" className="scene iconScene">
      {icons.map((d, i) => (
        <g key={d} transform={`translate(${28 + (i % 4) * 68} ${22 + Math.floor(i / 4) * 72})`}>
          <rect width="60" height="64" rx="13" className="iconTile" />
          <path
            d={d}
            transform="translate(9 11) scale(1.75)"
            pathLength="1"
            className="iconLine"
            style={{ animationDelay: i * 0.22 + 's' }}
          />
        </g>
      ))}
    </svg>
  )
}
