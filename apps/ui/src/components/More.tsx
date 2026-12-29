import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

export function More({
  title,
  children,
  open = false,
}: {
  title: ReactNode
  children: ReactNode
  open?: boolean
}) {
  return (
    <details open={open}>
      <summary>
        {title}
        <ChevronDown size={15} />
      </summary>
      <div className="more">{children}</div>
    </details>
  )
}
