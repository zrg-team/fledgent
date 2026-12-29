import type { ReactNode } from 'react'

export function Setting({
  title,
  body,
  children,
}: {
  title: string
  body: string
  children: ReactNode
}) {
  return (
    <div className="setting">
      <div>
        <b>{title}</b>
        <p>{body}</p>
      </div>
      {children}
    </div>
  )
}
