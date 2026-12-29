import { Pixels } from './Pixels'

const hero = ['  rrr  ', ' rrrrr ', ' sksks ', ' sssss ', '  bbb  ', ' sbbbs ', '  b b  ', ' kk kk ']
const slime = ['  ggg  ', ' ggggg ', 'gwkgwkg', 'ggggggg', 'g ggg g']
const coin = [' yy ', 'yooy', 'yooy', ' yy ']

/** A small platform game that runs by itself. */
export function GameCover() {
  return (
    <svg
      viewBox="0 0 320 180"
      className="scene gameScene"
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
    >
      <rect width="320" height="180" fill="#6cc3e8" />
      <g className="clouds" fill="#d9f2fb">
        {[30, 160, 290, 350, 480].map((x, i) => (
          <path key={x} d={`M${x} ${34 + (i % 2) * 16}h8v-6h10v-6h16v6h10v6h8v8h-52z`} />
        ))}
      </g>
      <g className="hills">
        {[0, 320].map((x) => (
          <path
            key={x}
            transform={`translate(${x})`}
            fill="#4ba889"
            d="M0 140v-24h16v-12h16v-12h28v12h16v12h24v12h24v-20h16v-12h32v-12h24v12h16v16h24v12h28v-12h24v12h32v16z"
          />
        ))}
      </g>
      <g className="ground">
        {Array.from({ length: 24 }, (_, i) => (
          <g key={i} transform={`translate(${i * 32} 140)`}>
            <rect width="32" height="40" fill="#8a5a3c" />
            <rect width="32" height="8" fill="#7ed957" />
            <path
              d="M4 8h6v5H4zm14 0h8v4h-8zM8 22h7v5H8zm14 8h6v5h-6z"
              fill={i % 2 ? '#6e4530' : '#76492f'}
            />
          </g>
        ))}
        {[150, 470].map((x) => (
          <g key={x}>
            <path d={`M${x} 100h64v12h-64z`} fill="#b9763f" />
            <path d={`M${x} 100h64v4h-64zm14 4h4v8h-4zm16 0h4v8h-4zm16 0h4v8h-4z`} fill="#e0a05a" />
            <Pixels rows={coin} colors={{ y: '#ffd34d', o: '#fff0a8' }} x={x + 10} y={80} size={4} />
            <Pixels rows={coin} colors={{ y: '#ffd34d', o: '#fff0a8' }} x={x + 38} y={80} size={4} />
          </g>
        ))}
        {[256, 576].map((x) => (
          <Pixels
            key={x}
            rows={slime}
            colors={{ g: '#b45bd6', w: '#fff', k: '#2b1838' }}
            x={x}
            y={120}
            size={4}
          />
        ))}
      </g>
      <g className="hero">
        <Pixels
          rows={hero}
          colors={{ r: '#e8453c', s: '#ffd7b0', k: '#2b2d3a', b: '#2f6fd0' }}
          x={76}
          y={100}
          size={5}
        />
      </g>
      <g fill="#fff">
        <path
          d="M14 14h4v-2h4v2h4v-2h4v2h4v6h-2v2h-2v2h-2v2h-2v2h-4v-2h-2v-2h-2v-2h-2v-2h-2z"
          fill="#e8453c"
        />
        <path
          d="M42 14h4v-2h4v2h4v-2h4v2h4v6h-2v2h-2v2h-2v2h-2v2h-4v-2h-2v-2h-2v-2h-2v-2h-2z"
          fill="#e8453c"
        />
        <path d="M284 12h8v16h-8zm12 0h8v16h-8z" />
      </g>
    </svg>
  )
}
