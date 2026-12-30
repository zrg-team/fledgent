import { useId } from 'react'

/** A camera shop's product page assembles inside a browser. */
export function PageCover() {
  const viewport = useId()
  return (
    <svg viewBox="0 0 320 180" className="scene pageScene">
      <rect x="32" y="15" width="256" height="150" rx="9" className="browser" />
      <clipPath id={viewport}>
        <rect x="32" y="15" width="256" height="150" rx="9" />
      </clipPath>
      <path d="M32 32h256" stroke="#00000018" />
      {['#fa8963', '#f4bb50', '#7ac2a4'].map((fill, i) => (
        <circle key={fill} cx={44 + i * 9} cy="24" r="2.5" fill={fill} />
      ))}
      <rect x="96" y="20" width="128" height="8" rx="4" fill="#ece6da" />
      <g clipPath={`url(#${viewport})`}>
        <g className="build">
          <g>
            <circle cx="53" cy="47" r="5.5" fill="#e65d35" />
            <circle cx="58" cy="47" r="5.5" fill="#ffba39" />
            <path d="M70 47h20" stroke="#22303a" strokeWidth="5" strokeLinecap="round" />
            <path d="M198 47h16m8 0h16m8 0h16" stroke="#a9a295" strokeWidth="3" strokeLinecap="round" />
          </g>
          <path fill="#142c39" d="M49 66h90v10H49zm0 14h68v10H49z" />
          <path stroke="#b8aea0" strokeWidth="3.6" strokeLinecap="round" d="M51 101h78m-78 7h61" />
          <g>
            <rect x="49" y="119" width="56" height="17" rx="8.5" fill="#ef6639" />
            <path fill="none" stroke="#fff" strokeWidth="1.8" d="M60 127.5h20m8 0h8m-4-4 4 4-4 4" />
          </g>
          <g>
            <circle cx="214" cy="106" r="48" fill="#ffd16b" />
            <ellipse cx="218" cy="138" rx="46" ry="5" fill="#a4492c44" />
            <g transform="rotate(-11 215 103)">
              <path fill="#253546" d="M178 75h17v11h-17zm28 9 5-12h21l6 12" />
              <rect x="169" y="80" width="91" height="51" rx="8" fill="#162533" />
              <rect x="169" y="79" width="91" height="47" rx="7" fill="#355368" />
              <path fill="#eeeadd" d="M169 87q0-8 8-8h75q8 0 8 8v7h-91z" />
              <rect x="175" y="84" width="17" height="6" rx="2" fill="#9bbcb9" />
              <circle cx="250" cy="87" r="3.5" fill="#ed633f" />
              <circle cx="219" cy="106" r="24" fill="#121f30" />
              <circle cx="219" cy="103" r="23" fill="#e6e7db" />
              <circle cx="219" cy="103" r="20" fill="#24384e" />
              <circle cx="219" cy="103" r="15" fill="#101c32" stroke="#608799" />
              <circle cx="219" cy="103" r="9" fill="#356674" />
              <circle cx="214" cy="98" r="5" fill="#bbebe8" />
              <circle cx="225" cy="109" r="2.4" fill="#87ced0" />
            </g>
            <path fill="#e55532" d="M263 61l2 7 7 2-7 2-2 7-2-7-7-2 7-2z" />
          </g>
          <g>
            {['#ed643e', '#284455', '#46ae93'].map((fill, i) => (
              <circle key={fill} cx={54 + i * 13} cy="150" r="4" fill={fill} />
            ))}
          </g>
        </g>
        <path className="pointer" d="M0 0l13 11-6.5.9L3.6 18z" />
      </g>
    </svg>
  )
}
