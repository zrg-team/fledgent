import type { ReactNode } from 'react'

/** The head of a page of the main menu. `sub` says what it is about, or how things stand right now. */
export function Heading({
  title,
  sub,
  children,
}: {
  title: string
  sub?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="heading">
      <div>
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {children}
    </header>
  )
}
