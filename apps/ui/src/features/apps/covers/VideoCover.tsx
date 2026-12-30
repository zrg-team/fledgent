import { useId } from 'react'

/** A phone plays three scenes with captions, and the timeline behind it moves along. */
export function VideoCover() {
  const glass = useId()
  const clips = [
    [18, 34, 'a'],
    [55, 52, 'b'],
    [206, 30, 'b'],
    [240, 62, 'a'],
  ] as const
  return (
    <svg viewBox="0 0 320 180" className="scene videoScene">
      <g className="tracks">
        <path d="M18 49H302" stroke="#eee0ff55" />
        {Array.from({ length: 35 }, (_, i) => (
          <path key={i} d={`M${20 + i * 8} 49v${i % 4 === 0 ? 7 : 3}`} stroke="#eee0ff66" />
        ))}
        {[62, 88].map((y, row) =>
          clips.map(([x, w, kind], i) => (
            <g key={y + '-' + i}>
              <rect
                x={x}
                y={y}
                width={w}
                height="21"
                rx="4"
                className={'clip ' + (row === 0 ? kind : kind === 'a' ? 'b' : 'a')}
              />
              {row === 1 ? (
                <path
                  d={`M${x + 6} ${y + 7}h${w * 0.6}m-${w * 0.6} 6h${w * 0.4}`}
                  stroke="#ffffffaa"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              ) : (
                <path d={`M${x + 5} ${y + 6}l7 5-7 5z`} fill="#fff8eb" />
              )}
            </g>
          )),
        )}
        <rect x="18" y="114" width="284" height="25" rx="4" className="clip sound" />
        {Array.from({ length: 91 }, (_, i) => {
          const h = 2 + 15 * Math.abs(Math.sin(i * 2.8) * Math.cos(i * 0.44))
          return <path key={i} d={`M${24 + i * 3} ${126 - h / 2}v${h}`} className="wave" />
        })}
        <g className="head">
          <path d="M16 48v92" />
          <path className="tip" d="M11 44h10v5l-5 5-5-5z" />
        </g>
      </g>
      <rect x="119" y="9" width="82" height="162" rx="14" className="phone" />
      <clipPath id={glass}>
        <rect x="123" y="13" width="74" height="154" rx="10.5" />
      </clipPath>
      <g clipPath={`url(#${glass})`}>
        <g className="reel">
          <g>
            <rect x="123" y="13" width="74" height="154" fill="#f08a5d" />
            <circle cx="163" cy="68" r="24" fill="#ffe7a6" />
            <path fill="#ffd5a1" d="M123 47h23v2h-23zm49 9h25v3h-25z" />
            <path fill="#a34a62" d="M123 90l13-10 9 4 19-19 15 16 8-5 10 8v60h-74z" />
            <path fill="#fff1c5" d="M152 77l12-12 13 14-12-5-3 4-3-3z" />
            <path fill="#412552" d="M123 95q20-7 39 5l35-15v83h-74z" />
            <path fill="#fca66a" d="M123 103h74v16h-74z" />
            <path fill="#ffdf90" d="M152 104h20v2h-20zm6 4h20v2h-20zm-12 4h23v2h-23z" />
            <path fill="#271f40" d="M123 109l45 10 29-9v58h-74z" />
            {[
              [128, 86],
              [138, 95],
              [189, 87],
              [197, 78],
            ].map(([x, y]) => (
              <path key={x} fill="#271f40" d={`M${x} ${y}l6 14h-3l6 13h-18l6-13h-3z`} />
            ))}
            <path d="M135 58l4 2 4-3m-1-5 4 2 4-3" stroke="#633559" fill="none" />
          </g>
          <g transform="translate(0 154)">
            <rect x="123" y="13" width="74" height="154" fill="#252053" />
            {Array.from({ length: 24 }, (_, i) => (
              <circle
                key={i}
                cx={124 + ((i * 47) % 74)}
                cy={22 + ((i * 63) % 99)}
                r={i % 4 ? 0.8 : 1.4}
                fill="#fff3d7"
              />
            ))}
            <circle className="ring" cx="160" cy="76" r="29" fill="none" stroke="#9478db" />
            <circle cx="160" cy="76" r="22" fill="#f59a75" />
            <path d="M138 76q25 9 41-11a22 22 0 0 1-41 11" fill="#d35971" />
            <path d="M138 75c-36 24 76-2 44-7" stroke="#ffdfa2" strokeWidth="4" fill="none" />
          </g>
          <g transform="translate(0 308)">
            <rect x="123" y="13" width="74" height="154" fill="#156761" />
            {Array.from({ length: 7 }, (_, i) => (
              <rect
                key={i}
                x={131 + i * 9}
                y={96 - ((i % 3) + 1) * 12}
                width="6"
                height={((i % 3) + 1) * 12}
                rx="3"
                fill="#96f3c8"
              />
            ))}
            <path
              d="M130 68l18-17 16 6 23-22m-10 0h10v10"
              stroke="#ffd873"
              strokeWidth="3.5"
              fill="none"
            />
          </g>
        </g>
        <rect x="148" y="19" width="24" height="6" rx="3" fill="#0c0d14" />
        {/* Captions light up word by word. */}
        <g className="words">
          <rect x="133" y="126" width="22" height="9" rx="3" />
          <rect x="158" y="126" width="29" height="9" rx="3" />
          <rect x="140" y="138" width="40" height="9" rx="3" />
        </g>
        <rect x="131" y="157" width="58" height="2.5" rx="1.2" fill="#ffffff55" />
        <rect x="131" y="157" width="58" height="2.5" rx="1.2" fill="#fff" className="played" />
      </g>
    </svg>
  )
}
