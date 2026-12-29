/** A web page that puts itself together in a browser window. */
export function PageCover() {
  return (
    <svg viewBox="0 0 320 180" className="scene pageScene">
      <rect x="38" y="16" width="244" height="148" rx="9" className="browser" />
      <path d="M38 34h244" stroke="#00000022" />
      <g fill="#c9c2b6">
        <circle cx="50" cy="25" r="3" />
        <circle cx="60" cy="25" r="3" />
        <circle cx="70" cy="25" r="3" />
        <rect x="96" y="21" width="128" height="8" rx="4" fill="#e9e3d8" />
      </g>
      <g className="build">
        <g>
          <rect x="54" y="43" width="26" height="6" rx="3" fill="#23323a" />
          <path d="M196 46h16m8 0h16m8 0h16" stroke="#a9a295" strokeWidth="3" strokeLinecap="round" />
        </g>
        <g fill="#23323a">
          <rect x="54" y="62" width="96" height="11" rx="3" />
          <rect x="54" y="78" width="74" height="11" rx="3" />
        </g>
        <g fill="#b3ac9f">
          <rect x="54" y="97" width="86" height="4" rx="2" />
          <rect x="54" y="105" width="66" height="4" rx="2" />
        </g>
        <rect x="54" y="116" width="44" height="13" rx="6.5" fill="#e8613c" />
        <g>
          <rect x="172" y="58" width="96" height="72" rx="8" fill="#f3c98b" />
          <circle cx="240" cy="78" r="10" fill="#fff4d8" />
          <path
            d="M172 118l26-24 20 17 16-12 34 26v-1a6 6 0 0 1-6 6h-84a6 6 0 0 1-6-6z"
            fill="#cf6f4a"
          />
        </g>
        <g fill="#eee7da">
          <rect x="54" y="140" width="66" height="40" rx="5" />
          <rect x="127" y="140" width="66" height="40" rx="5" />
          <rect x="200" y="140" width="66" height="40" rx="5" />
        </g>
      </g>
      {/* Hides what the page has below the fold. */}
      <path d="M0 164h320v16H0z" className="fold" />
      <path className="pointer" d="M0 0l13 11-6.5.9L3.6 18z" />
    </svg>
  )
}
