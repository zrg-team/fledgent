import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'

/** The member that another page leads to, for each project. */
const asked = new Map<string, string>()

/** Opens the panel of a member on the Team page. */
export function openMember({ a, go }: Ctx, member: string) {
  asked.set(a.id, member)
  go('team')
}
/** Taken up by the Team page when it opens. Later it starts without a panel again. */
export function useAskedMember(project: string) {
  const [member] = useState(() => asked.get(project))
  useEffect(() => void asked.delete(project), [project])
  return member
}
