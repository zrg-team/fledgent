import type { ReactNode, Ref } from 'react'

/** What it is in a few words, and below that its mark and its name. */
export function DetailsTitle({
  kind,
  mark,
  ref,
  children: name,
}: {
  kind: ReactNode
  mark: ReactNode
  /** For the keyboard, which goes on from here when the button that was pressed is gone. */
  ref?: Ref<HTMLElement>
  children: ReactNode
}) {
  return (
    <header className="detailsTitle" ref={ref} tabIndex={ref ? -1 : undefined}>
      {mark}
      <div>
        <h2>{name}</h2>
        <small>{kind}</small>
      </div>
    </header>
  )
}
