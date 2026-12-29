import { type ReactNode, useId } from 'react'
import { SkillPath } from './SkillPath'

/**
 * New skills on their way to the agent: what happens with them now, and how far they are. What the
 * user can do comes last, in a `ReviewBar`.
 */
export function ReviewCard({
  title,
  about,
  path,
  children,
}: {
  title: ReactNode
  about: ReactNode
  path: { drafted: number; tested: number; added: number }
  children: ReactNode
}) {
  const id = useId()
  return (
    <section className="card review" aria-labelledby={id}>
      <div className="reviewHead">
        <div>
          <h2 id={id}>{title}</h2>
          <p>{about}</p>
        </div>
        <SkillPath {...path} />
      </div>
      {children}
    </section>
  )
}

/** What happens next, and the buttons for it. It stays in view while the list passes. */
export const ReviewBar = ({ children }: { children: ReactNode }) => (
  <div className="reviewBar" data-foot>
    {children}
  </div>
)
