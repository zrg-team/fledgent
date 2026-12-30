/** A travel deck, from a title slide to the route and the numbers. */
export function SlidesCover() {
  return (
    <svg viewBox="0 0 320 180" className="scene slidesScene">
      <rect x="68" y="15" width="184" height="104" rx="6" fill="#f7be67" transform="rotate(7 160 67)" />
      <rect
        x="55"
        y="23"
        width="210"
        height="118"
        rx="7"
        fill="#7ebbb7"
        transform="rotate(-6 160 82)"
      />
      <rect x="45" y="33" width="230" height="129" rx="7" fill="#fff4d5" className="deck" />
      <g className="slide">
        <circle cx="222" cy="81" r="31" fill="#ff8852" />
        <path fill="#59a299" d="M134 154l36-53 11 11 32-47 46 61 16-20v48q0 8-8 8H134z" />
        <path fill="#fffbec" d="M190 99l23-34 25 33-21-11-7 6-5-4z" />
        <path
          fill="#235166"
          d="M45 135l48-10 41 14 41-18 28 10 31-19 11 3 30-19v58q0 8-8 8H53q-8 0-8-8z"
        />
        <path fill="#143449" d="M45 147l55-8 83 10 92-18v23q0 8-8 8H53q-8 0-8-8z" />
        <path d="M183 58l5 3 6-4m-20 8 4 3 6-4" fill="none" stroke="#15364a" strokeWidth="1.6" />
        <path d="M64 53h29" stroke="#f57442" strokeWidth="4" />
        <path d="M64 70h97M64 85h76" stroke="#143449" strokeWidth="11" />
        <path d="M64 101h77m-77 7h51" stroke="#7e918d" strokeWidth="3" />
      </g>
      <g className="slide">
        <path d="M64 55h98" stroke="#15364a" strokeWidth="9" />
        <path
          d="M45 128l29-24 16 7 17-16 41 26 26-28 40-9 8 19 28-13 25 5v59q0 8-8 8H53q-8 0-8-8z"
          fill="#9bd0c4"
        />
        <path
          d="M80 122C115 67 135 85 160 114S219 131 237 74"
          fill="none"
          stroke="#183a4d"
          strokeDasharray="5 4"
          strokeWidth="2.5"
        />
        {[
          [80, 122],
          [160, 114],
          [237, 74],
        ].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="7" fill="#ed6138" stroke="#fff" strokeWidth="3" />
        ))}
      </g>
      <g className="slide">
        <rect x="45" y="33" width="230" height="129" rx="7" fill="#15364a" />
        <path d="M64 55h99" stroke="#fef5df" strokeWidth="9" />
        {[35, 51, 44, 67].map((h, i) => (
          <rect
            key={h}
            x={65 + i * 31}
            y={143 - h}
            width="23"
            height={h}
            rx="3"
            fill={i === 3 ? '#ff9654' : '#72bfb1'}
          />
        ))}
        <path d="M200 88h54" stroke="#ff9654" strokeWidth="12" />
        <path d="M200 108h50m-50 9h38" stroke="#a1c7c4" strokeWidth="4" />
      </g>
    </svg>
  )
}
