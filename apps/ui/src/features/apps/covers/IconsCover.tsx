/** A folded bird on its construction grid and the same mark in three app tiles. */
const folds = [
  'M-54-34L-6-19 10 18Z',
  'M-54-34L-7 26 10 18Z',
  'M-7 26L-30 50 10 32 10 18Z',
  'M-6-19L10-27 10 18Z',
  'M10 32L10-27 38-38Z',
  'M38-38 56-17 24-17Z',
]
const paper = ['#fff2ca', '#ffb84a', '#fa7356', '#b99dfa', '#5be0be', '#c3fbe9']

function Bird({ ink }: { ink?: string }) {
  return folds.map((d, i) => <path key={d} d={d} fill={ink ?? paper[i]} />)
}

export function IconsCover() {
  return (
    <svg viewBox="0 0 320 180" className="scene iconScene">
      <g transform="translate(110 87) scale(1.22)">
        <g stroke="#dbd6ff29" strokeWidth=".75" fill="none">
          {[-48, -24, 0, 24, 48].map((x) => (
            <path key={x} d={`M${x} -58v116M-66 ${x}h132`} />
          ))}
          <circle r="48" />
          <path d="M-60-39L50 51M-48 62L55-56M10-56v112" />
        </g>
        <Bird />
        {folds.map((d, i) => (
          <path
            key={d}
            d={d}
            pathLength="1"
            className="iconLine"
            style={{ animationDelay: i * 0.28 - 1.4 + 's' }}
          />
        ))}
        {[
          [-54, -34],
          [-30, 50],
          [38, -38],
          [56, -17],
          [10, 18],
        ].map(([x, y]) => (
          <rect
            key={x}
            x={x! - 2}
            y={y! - 2}
            width="4"
            height="4"
            fill="#fff"
            stroke="#8468ed"
            strokeWidth=".8"
          />
        ))}
      </g>
      {['#171333', '#fff4db', '#7758d5'].map((color, i) => (
        <g key={color} transform={`translate(249 ${39 + 51 * i})`}>
          <rect x="-22" y="-22" width="44" height="44" rx="11" fill={color} stroke="#ffffff42" />
          <g transform="scale(.3)">
            <Bird ink={[undefined, '#241d4a', '#fff'][i]} />
          </g>
        </g>
      ))}
    </svg>
  )
}
