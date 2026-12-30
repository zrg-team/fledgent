import type { ReactNode } from 'react'
import { Brand } from '../../components/Brand'
import type { BitScene } from '../../app/bitScene'

/** A folder that opens. Bit lives in the large one. */
export function Folder({
  small,
  open,
  label,
  bit,
  children,
}: {
  small?: boolean
  open?: boolean
  /** Its name, while the user types it. */
  label?: string
  bit?: BitScene
  children?: ReactNode
}) {
  return (
    <span
      className="obFolder"
      data-small={small || undefined}
      data-open={open || undefined}
      aria-hidden="true"
    >
      <span className="obBack" />
      {bit && (
        <span className="obInside">
          <Brand scene={bit} />
        </span>
      )}
      <span className="obPaper" />
      <span className="obPaper" />
      <span className="obPaper" />
      <span className="obFront">
        {label !== undefined && <b>{label || '…'}</b>}
        {children}
      </span>
    </span>
  )
}
