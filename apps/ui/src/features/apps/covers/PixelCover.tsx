import { Pixels } from './Pixels'

const body = [
  '    hhhh    ',
  '   hHHHHh   ',
  '  hHHHHHHh  ',
  '  hHvvvvvh  ',
  '  hHvkvkvh  ',
  '  hhHHHHhh  ',
  ' rrbBBBBb s ',
  'rrrbBBBBbssS',
  'rrRbByyBbssS',
  ' rRbBBBBbssS',
  '  RbbbbbbsS ',
]
/** Contact, passing, and the same with the other leg in front. */
const legs = [
  ['   ll  LL   ', '  ll    LL  ', '  ff    FF  '],
  ['    llLL    ', '    ll LL   ', '    ff FF   '],
  ['   LL  ll   ', '  LL    ll  ', '  FF    ff  '],
  ['    LLll    ', '    LL ll   ', '    FF ff   '],
]
const colors = {
  h: '#5b6e8c',
  H: '#c9d6e6',
  v: '#22304a',
  k: '#ffe08a',
  f: '#3f4c69',
  F: '#2a3350',
  r: '#d8434e',
  R: '#97283f',
  b: '#40679e',
  B: '#6d9bd6',
  y: '#ffd15c',
  s: '#b9783f',
  S: '#7d4a2c',
  l: '#8da2c0',
  L: '#596b8b',
}
const frame = (i: number) => [...body, ...legs[i]!]
/** On passing frames the figure stands one pixel higher. */
const lift = (i: number) => (i % 2 ? -1 : 0)
const grass = [
  'ggGgggggGggggggg',
  'GgdGgGgdgGgGgdgG',
  'dddddddddddddddd',
  'ddDdddddddDddddd',
  'dddddddddddddddd',
  'dddddDdddddddDdd',
]

/** A knight walks, and the sheet beside it shows which frame is seen at the moment. */
export function PixelCover() {
  return (
    <svg
      viewBox="0 0 320 180"
      className="scene pixelScene"
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
    >
      <g fill="#ffffff0d">
        {Array.from({ length: 7 }, (_, j) =>
          Array.from({ length: 12 }, (_, i) =>
            (i + j) % 2 ? null : <rect key={i + ' ' + j} x={i * 14} y={j * 21} width="14" height="21" />,
          ),
        )}
      </g>
      <g className="turf">
        {[0, 1, 2].map((i) => (
          <Pixels
            key={i}
            rows={grass}
            colors={{ g: '#6fbf5b', G: '#a4dc6b', d: '#7a4c3a', D: '#5d3830' }}
            x={i * 112}
            y={140}
            size={7}
          />
        ))}
      </g>
      {[0, 1, 2, 3].map((i) => (
        <g key={i} className="frame" style={{ animationDelay: i * 0.18 - 0.77 + 's' }}>
          <Pixels rows={frame(i)} colors={colors} x={42} y={42 + lift(i) * 3.5} size={7} />
        </g>
      ))}
      <rect x="168" width="160" height="180" fill="#171a2b" />
      {[0, 1, 2, 3].map((i) => {
        const x = 182 + (i % 2) * 64,
          y = 16 + Math.floor(i / 2) * 62
        return (
          <g key={i}>
            <rect x={x} y={y} width="58" height="56" fill="#272c45" />
            <rect
              x={x}
              y={y}
              width="58"
              height="56"
              className="now"
              style={{ animationDelay: i * 0.18 - 0.77 + 's' }}
            />
            <Pixels rows={frame(i)} colors={colors} x={x + 11} y={y + 8 + lift(i) * 1.5} size={3} />
          </g>
        )
      })}
      {['#22304a', '#5b6e8c', '#c9d6e6', '#97283f', '#d8434e', '#ffd15c', '#40679e', '#6d9bd6'].map(
        (c, i) => (
          <rect key={c} x={182 + i * 15.25} y="146" width="15.25" height="16" fill={c} />
        ),
      )}
    </svg>
  )
}
