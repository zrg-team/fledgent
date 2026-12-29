import type { App } from '@fledgent/contracts'
import { useState } from 'react'
import type { SkillInfo } from './useSkillInfo'

/** What the user wants of an app: its parts, its instructions and which warnings are accepted. */
export function useChoice(app: App, info: SkillInfo) {
  const [off, setOff] = useState<string[]>([]),
    [accepted, accept] = useState<string[]>([]),
    [brief, write] = useState(app.brief)
  const flip = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
  const risky = app.skills.filter((s) => info[s.id]?.risky).map((s) => s.id)
  const isOn = (id: string) => !off.includes(id) && (!risky.includes(id) || accepted.includes(id))
  return {
    brief,
    write,
    /** Skills with warnings that the user has not accepted. They are left out. */
    held: risky.filter((id) => !accepted.includes(id) && !off.includes(id)),
    isOn,
    /** Turning on a skill with warnings is the same as accepting them. */
    flip(id: string) {
      if (risky.includes(id)) accept(isOn(id) ? accepted.filter((x) => x !== id) : [...accepted, id])
      if (!risky.includes(id) || off.includes(id)) setOff(flip(off, id))
    },
    skills: app.skills.filter((s) => isOn(s.id)),
    tools: app.tools.filter(isOn),
    risks: accepted,
  }
}
export type Choice = ReturnType<typeof useChoice>
