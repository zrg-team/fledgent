/** A phone plays three scenes with captions, and the timeline behind it moves along. */
export function VideoCover() {
  const clips = [
    [18, 34, 'a'],
    [55, 52, 'b'],
    [206, 30, 'b'],
    [240, 62, 'a'],
  ] as const
  return (
    <svg viewBox="0 0 320 180" className="scene videoScene">
      <g className="tracks">
        {[62, 88, 114].map((y, row) =>
          clips.map(([x, w, kind], i) => (
            <rect
              key={y + '-' + i}
              x={x + row * 7 * (i % 2 ? 1 : -1)}
              y={y}
              width={w}
              height="18"
              rx="4"
              className={'clip ' + (row === 2 ? 'sound' : kind)}
            />
          )),
        )}
        <path
          className="wave"
          d="M22 123h2m2-3v6m3-9v12m3-8v4m3-7v10m3-6v2m170-3v5m3-9v12m3-10v7m3-4v2m18-5v8m3-10v12m3-7v3m3-6v8m3-4v2m3-6v9m3-7v4"
        />
        <g className="head">
          <path d="M16 48v92" />
          <path className="tip" d="M11 44h10v5l-5 5-5-5z" />
        </g>
      </g>
      <rect x="119" y="9" width="82" height="162" rx="14" className="phone" />
      <clipPath id="phoneGlass">
        <rect x="123" y="13" width="74" height="154" rx="10.5" />
      </clipPath>
      <g clipPath="url(#phoneGlass)">
        <g className="reel">
          <g>
            <rect x="123" y="13" width="74" height="154" fill="#f08a5d" />
            <circle cx="160" cy="70" r="19" fill="#ffd9a0" />
            <path d="M123 108l24-24 17 18 12-11 21 21v55h-74z" fill="#7a3b5e" />
            <path d="M123 128l19-15 21 19 15-11 19 14v32h-74z" fill="#46284d" />
          </g>
          <g transform="translate(0 154)">
            <rect x="123" y="13" width="74" height="154" fill="#3b6fd8" />
            <circle
              className="ring"
              cx="160"
              cy="76"
              r="24"
              fill="none"
              stroke="#bfe0ff"
              strokeWidth="6"
            />
            <circle cx="160" cy="76" r="11" fill="#fff" />
          </g>
          <g transform="translate(0 308)">
            <rect x="123" y="13" width="74" height="154" fill="#1f9d84" />
            <path d="M136 104V84h10v20zm19 0V68h10v36zm19 0V52h10v52z" fill="#d6fff2" />
          </g>
        </g>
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
