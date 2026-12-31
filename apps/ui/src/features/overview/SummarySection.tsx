import { ArrowUpRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** The heading opens the full list, the rows below it open individual items. */
export function SummarySection({
  icon: Icon,
  title,
  count,
  open,
  children,
}: {
  icon: LucideIcon
  title: string
  count?: string
  open: () => void
  children: ReactNode
}) {
  return (
    <section className="card summarySection">
      <h2>
        <button onClick={open}>
          <Icon />
          {title}
          {count && <small>{count}</small>}
          <ArrowUpRight />
        </button>
      </h2>
      {children}
    </section>
  )
}
