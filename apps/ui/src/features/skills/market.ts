import type { Kit, MarketPick, TopicShare } from '@fledgent/contracts'

/** A catalog entry can have a different display name from the installed skill. */
export function installedSkill(kit: Kit, pick: MarketPick & { name: string }) {
  return (
    kit.skills.find((s) => s.origin?.registry === pick.registry && s.origin.id === pick.id) ??
    kit.skills.find((s) => s.scope !== 'learned' && s.name === pick.name)
  )
}

const sum = (list: number[]) => list.reduce((n, x) => n + x, 0)
const change = (weekly: number[]) => {
  const [before, now] = weekly.slice(-2)
  return before ? now / before - 1 : undefined
}
/** A topic with few installs doubles easily, so it does not count as the fastest one. */
const enough = 0.01

/** What the installs of the last weeks say about the market as a whole. */
export function trendsOf(topics: TopicShare[]) {
  const weeks = (topics[0]?.weekly ?? []).map((_, i) => sum(topics.map((s) => s.weekly[i])))
  const week = weeks.at(-1) ?? 0
  const [fastest] = topics
    .filter((s) => s.topic !== 'other' && (s.weekly.at(-2) ?? 0) > week * enough)
    .map((s) => ({ topic: s.topic, by: change(s.weekly) ?? 0 }))
    .sort((x, y) => y.by - x.by)
  return { week, growth: change(weeks), fastest }
}
