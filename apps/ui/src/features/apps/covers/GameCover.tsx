import { Pixels } from './Pixels'

const fox = [
  '      kk     kk ',
  '      kokkkkkok ',
  '      kooyyyook ',
  '     koyyoyyyyk ',
  '     koookookok ',
  ' kk  kowwkwkwkkk',
  'kwk  kwwwwwwwwk ',
  'kwwkkkrrrrrrrk  ',
  ' koyoorkoywwok  ',
  ' koookoookwwkk  ',
  '  kkkkooyyook   ',
  '    kkookkook   ',
  '    kkkk  kkkk  ',
]
const slime = [
  '   kkkkk   ',
  '  kpppppk  ',
  ' kphhppppk ',
  ' kpppppppk ',
  'kpwkkpwkkpk',
  'kpppppppppk',
  ' kddkkdddk ',
  '  kk  kkk  ',
]
const coin = ['  kkk  ', ' kowok ', 'kowyook', 'kywyook', 'kyyyoak', ' kooak ', '  kkk  ']
const colors = {
  k: '#301e49',
  o: '#f47a32',
  y: '#ffbc45',
  a: '#b74732',
  r: '#d93050',
  w: '#fff7d6',
  p: '#ac59d4',
  h: '#ffb8f4',
  d: '#703b99',
}

/** A fox jumps onto a log, takes both coins and clears a slime. The course repeats every 320px. */
export function GameCover() {
  return (
    <svg
      viewBox="0 0 320 180"
      className="scene gameScene"
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
    >
      <circle cx="233" cy="54" r="29" fill="#fff1b8" />
      <g className="clouds" fill="#fff8db">
        {[0, 320].map((x) => (
          <path
            key={x}
            transform={`translate(${x})`}
            d="M16 50h12v-6h9v-6h19v6h8v6h19v5H16zM113 23h13v-6h16v6h18v3h-47zM202 42h17v-4h24v4h16v4h-57zM276 68h11v-7h14v7h14v3h-39z"
          />
        ))}
      </g>
      <g className="hills">
        {[0, 320].map((x) => (
          <g key={x} transform={`translate(${x})`}>
            <path
              fill="#7bbdc1"
              d="M0 126V94h12V82h12V70h9V59h24v9h10v11h10v10h14v9h30V85h12V71h16V60h18V48h24v12h12v11h12v11h18v11h24v-9h13V71h18v8h10v15h22v40z"
            />
            <path
              fill="#a4d9ca"
              d="M33 59h24v9H47v11H36v8H24V70h9zm134-11h24v12h-16v11h-13v11h-12v10h-17V71h16V60h18z"
            />
            <path
              fill="#428c98"
              d="M0 146V96h32v9h26v12h20v6h36v-10h19v-7h28v13h40v-9h21v-9h10v-9h16v-8h18v8h13v12h18v-8h23v50z"
            />
            {Array.from({ length: 16 }, (_, i) => (
              <path
                key={i}
                fill={i % 3 ? '#256274' : '#317780'}
                transform={`translate(${10 + i * 20} 146) scale(1 ${0.5 + ((i * 7) % 11) / 12})`}
                d="M-10 0v-16h4v-6h-3v-6h5v-7h2v-8h4v8h2v7h5v6H6v6h4V0z"
              />
            ))}
          </g>
        ))}
      </g>
      <g className="ground">
        <path fill="#4a2d50" d="M0 142h640v38H0z" />
        {Array.from({ length: 20 }, (_, i) => (
          <g key={i} transform={`translate(${i * 32} 142)`}>
            <path fill="#774559" d="M0 5h32v15H21v-3H9v5H0zm12 19h7v5h-7zm13 10h5v4h-5z" />
            <path fill="#419668" d="M0 0h32v9h-7v5h-6V9H9v3H3V8H0z" />
            <path fill="#98d654" d="M0 0h32v5h-9v3h-6V5H6v3H0z" />
            <path fill="#d8ed78" d="M0 0h32v2H0z" />
            {i % 2 === 0 && <path fill="#5ca548" d="M8 0v-4H5v-4h5v4h3v-2h4v3h-2v3z" />}
          </g>
        ))}
        {[0, 320].map((x) => (
          <g key={x} transform={`translate(${x})`}>
            <path fill="#563349" d="M146 100h64v11h-4v4h-56v-4h-4z" />
            <path fill="#b56640" d="M148 103h16v8h-16zm19 0h20v9h-20zm23 0h18v8h-18z" />
            <path fill="#82cb4b" d="M145 99h66v6h-11v3h-4v-3h-37v3h-5v-3h-9z" />
            <path fill="#e5ec74" d="M145 99h66v2h-66z" />
            {[0, 1].map((i) => (
              <g key={i} className="coin" style={{ animationDelay: i * 0.4 - 0.34 + 's' }}>
                <Pixels rows={coin} colors={colors} x={152 + i * 32} y={70} size={3} />
              </g>
            ))}
            <Pixels rows={slime} colors={colors} x={258} y={118} size={3} />
          </g>
        ))}
      </g>
      <g className="hero">
        <Pixels rows={fox} colors={colors} x={66} y={103} size={3} />
      </g>
      {[14, 36, 58].map((x) => (
        <g key={x} transform={`translate(${x} 13)`}>
          <path fill="#59324c" d="M0 2h2V0h6v2h2V0h6v2h2v8h-3v3h-3v3H6v-3H3v-3H0z" />
          <path fill="#ff5460" d="M2 3h5v2h4V3h5v5h-3v3h-3v3H8v-3H5V8H2z" />
          <path fill="#fff0d8" d="M3 3h3v3H3z" />
        </g>
      ))}
    </svg>
  )
}
