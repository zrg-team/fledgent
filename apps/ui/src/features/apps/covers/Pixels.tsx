export type Pixel = {
  /** Each letter is a pixel. A space stays empty. */
  rows: string[]
  colors: Record<string, string>
  x: number
  y: number
  size: number
}

/** A small pixel picture. Neighbours of one colour share a rectangle, so there is little to draw. */
export function Pixels({ rows, colors, x, y, size }: Pixel) {
  const paths: Record<string, string> = {}
  rows.forEach((row, j) => {
    for (let i = 0, end = 0; i < row.length; i = end) {
      const c = row[i]!
      for (end = i + 1; row[end] === c; ) end++
      if (colors[c]) paths[c] = (paths[c] ?? '') + `M${i} ${j}h${end - i}v1h${i - end}z`
    }
  })
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      {Object.entries(paths).map(([c, d]) => (
        <path key={c} d={d} fill={colors[c]} />
      ))}
    </g>
  )
}
