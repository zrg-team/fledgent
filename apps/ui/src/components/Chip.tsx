import type { ReactNode } from 'react'

/** A word about something. `ask` is only for what needs the user. */
export function Chip({ children, tone }: { children: ReactNode; tone?: 'good' | 'warn' | 'ask' }) {
  return (
    <span className="chip" data-tone={tone}>
      {children}
    </span>
  )
}
