import { type Client, clients } from '@fledgent/contracts'

/** Twelve lines around the middle. As one path, because a list shows this mark many times. */
const rays = Array.from({ length: 12 }, (_, i) => {
  const at = (from: number) =>
    [Math.sin, (a: number) => -Math.cos(a)]
      .map((side) => (12 + from * side((i * Math.PI) / 6)).toFixed(2))
      .join(' ')
  return `M${at(10.5)}L${at(2.5)}`
}).join('')

/** One mark per client, so a new client cannot be added without its own. */
const marks: Record<Client, string> = {
  claude: rays,
  codex: 'M7 20c-4-2-7-8-4-12 2-4 7-6 11-5 6 1 10 9 6 14-2 3-7 6-13 3ZM7 9l3 3-3 3m6 0h4',
  opencode: 'M4 3h16v18H4zM9 8h6v8H9z',
}

export function Logo({ index }: { index: number }) {
  return (
    <span className="clientLogo" style={{ color: 'var(--body)' }}>
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.25}
        strokeLinecap="round"
      >
        <path d={marks[clients[index]]} />
      </svg>
    </span>
  )
}
