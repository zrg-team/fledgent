import { clientFacts, clients } from '@fledgent/contracts'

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
        <path d={clientFacts[clients[index]].logo} />
      </svg>
    </span>
  )
}
