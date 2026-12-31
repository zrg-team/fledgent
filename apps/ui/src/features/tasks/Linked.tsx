import { Link2Off } from 'lucide-react'
import type { ReactNode } from 'react'

/** Something that was added to a task. Its button takes only the link away, never the thing itself. */
export function Linked({
  label,
  unlink,
  children,
}: {
  label: string
  unlink: () => void
  children: ReactNode
}) {
  return (
    <div className="ftLinked">
      {children}
      <button className="iconBtn small ftUnlink" aria-label={label} data-tip={label} onClick={unlink}>
        <Link2Off />
      </button>
    </div>
  )
}
