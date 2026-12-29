import type { MarketDetail, MarketPick } from '@fledgent/contracts'
import { useEffect, useState } from 'react'
import { useLocal } from '../../lib/useLocal'
import { marketSkill } from '../../services/api'

/** `null`: there was no answer. A skill that is missing here is still being checked. */
export type SkillInfo = Record<string, MarketDetail | null>
const known: SkillInfo = {}

/** Downloads and checks the skills of an app, so their grades and warnings are the current ones. */
export function useSkillInfo(picks: MarketPick[]): SkillInfo {
  const [info, show] = useState(known)
  useEffect(() => {
    let live = true
    for (const pick of picks) {
      if (known[pick.id]) continue
      marketSkill(pick)
        .catch(() => null)
        .then((found) => {
          known[pick.id] = found
          if (live) show({ ...known })
        })
    }
    return () => void (live = false)
  }, [])
  return useLocal(info)
}
