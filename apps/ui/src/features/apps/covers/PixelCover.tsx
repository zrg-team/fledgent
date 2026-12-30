import { Pixels } from './Pixels'

const body = [
  '      kkkkkk       ',
  '   kkkrRRRrrk      ',
  '  krRRrkkkkrk      ',
  '  krkk  kyyyk      ',
  '  kk  kkhHHHhkk    ',
  '     khHWWWHHhhk   ',
  '     kHWWWHHHhhk   ',
  '    khHHHHHHHHhhk  ',
  '    khhkkkkkkkkkk  ',
  '     khhkvvyvvyvk  ',
  '     khhkvvyvvyvk  ',
  '    kkrkhhHHHHhhk  ',
  '   krRRrkkkkkkkk   ',
  '  krRRrrryyrkkhkk  ',
  '  kRrkkhhkkkkyyyyk ',
  ' krRkhHHhkhkyyRRyyk',
  ' kRrkhhhhkHkyRyyRyk',
  'krRrkkkkkkhkyRrrRyk',
  'krkkkbhhbhbkyyrryyk',
  'kk   kkkkkkkkyyyyk ',
]
const legs = [
  ['    khhk   khhk    ', '   kbhhk   khHHk   ', '   kbbbk   kbhhhk  ', '   kkkkk   kkkkkk  '],
  ['    kbhhkkhHhk     ', '   kbbhk khhhk     ', '   kkkk  kbhhhk    ', '         kkkkkk    '],
  ['    khHHk  kbhk    ', '   khhhk   kbhhk   ', '   kbhhk   kbbbhk  ', '   kkkkk   kkkkkk  '],
  ['      khHkkbhk     ', '      khhk kbbhk   ', '      khhhk kkkk   ', '      kkkkk        '],
]
const colors = {
  k: '#201c40',
  v: '#38345a',
  b: '#3e5082',
  h: '#708cc2',
  H: '#b7dafb',
  W: '#f6ffff',
  r: '#ad2756',
  R: '#ff5466',
  y: '#ffd05f',
}
const frame = (i: number) => [...body, ...legs[i]!]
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
            (i + j) % 2 ? null : (
              <rect key={i + ' ' + j} x={i * 14} y={j * 21} width="14" height="21" />
            ),
          ),
        )}
      </g>
      <path
        fill="#33245342"
        d="M0 140v-34h14V95h10v17h9v-6h9v9h75v-10h8V83h6v6h6v-6h6v28h9V98h16v42z"
      />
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
      <ellipse cx="84" cy="141" rx="46" ry="4" fill="#2c21556b" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i} className="frame" style={{ animationDelay: i * 0.18 - 0.77 + 's' }}>
          <Pixels rows={frame(i)} colors={colors} x={36} y={20} size={5} />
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
            <Pixels rows={frame(i)} colors={colors} x={x + 10} y={y + 4} size={2} />
          </g>
        )
      })}
      {[colors.v, colors.b, colors.h, colors.H, colors.W, colors.r, colors.R, colors.y].map((c, i) => (
        <rect key={c} x={182 + i * 15.25} y="146" width="15.25" height="16" fill={c} />
      ))}
    </svg>
  )
}
