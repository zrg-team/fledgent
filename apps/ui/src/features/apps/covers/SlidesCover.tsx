/** A deck: the front slide builds up, then moves to the back. */
export function SlidesCover() {
  return (
    <svg viewBox="0 0 320 180" className="scene slidesScene">
      <g className="slide">
        <rect x="62" y="28" width="196" height="118" rx="7" fill="#fbf7ef" />
        <rect x="62" y="28" width="82" height="118" rx="7" fill="#e4573d" />
        <circle cx="103" cy="87" r="24" fill="#ffd9a0" />
        <rect x="160" y="54" width="78" height="10" rx="2" fill="#2a2a33" />
        <rect x="160" y="70" width="56" height="10" rx="2" fill="#2a2a33" />
        <rect x="160" y="94" width="72" height="4" rx="2" fill="#a59f92" />
        <rect x="160" y="103" width="60" height="4" rx="2" fill="#a59f92" />
      </g>
      <g className="slide">
        <rect x="62" y="28" width="196" height="118" rx="7" fill="#20304f" />
        <rect x="80" y="44" width="92" height="9" rx="2" fill="#f4f6fb" />
        <g className="bars" fill="#6fb1ff">
          <rect x="84" y="98" width="20" height="32" rx="2" />
          <rect x="112" y="84" width="20" height="46" rx="2" />
          <rect x="140" y="90" width="20" height="40" rx="2" />
          <rect x="168" y="70" width="20" height="60" rx="2" fill="#ffc861" />
        </g>
        <rect x="204" y="76" width="38" height="16" rx="3" fill="#ffc861" />
        <rect x="204" y="100" width="38" height="4" rx="2" fill="#8fa2c6" />
        <rect x="204" y="108" width="30" height="4" rx="2" fill="#8fa2c6" />
      </g>
      <g className="slide">
        <rect x="62" y="28" width="196" height="118" rx="7" fill="#1f8a74" />
        <rect x="80" y="48" width="110" height="12" rx="2" fill="#eafff8" />
        <g fill="#eafff8" fillOpacity=".9">
          <rect x="80" y="82" width="46" height="46" rx="5" />
          <rect x="137" y="82" width="46" height="46" rx="5" />
          <rect x="194" y="82" width="46" height="46" rx="5" />
        </g>
        <g fill="none" stroke="#1f8a74" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M93 105l7 7 13-14" />
          <circle cx="160" cy="105" r="9" />
          <path d="M208 113l9-16 9 16z" />
        </g>
      </g>
    </svg>
  )
}
