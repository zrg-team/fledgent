import type { ReactNode } from 'react'

/** A line with a check box: what it is, a word about it, and at the right what it brings. */
export function Tick({
  on,
  set,
  name,
  about,
  mark,
  disabled = false,
  children,
}: {
  on: boolean
  set: (on: boolean) => void
  name: ReactNode
  about?: ReactNode
  /** Stands before the name. */
  mark?: ReactNode
  disabled?: boolean
  children?: ReactNode
}) {
  return (
    <label className="row tick" data-off={disabled || undefined}>
      <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => set(e.target.checked)} />
      {mark}
      <span>
        <b>{name}</b>
        {about && <small>{about}</small>}
      </span>
      {children && <em>{children}</em>}
    </label>
  )
}
