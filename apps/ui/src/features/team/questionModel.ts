import type { TeamAnswer, TeamMember, TeamQuestion, View } from '@fledgent/contracts'
import { isHere } from '../../lib/here'

export const choices = ['YES', 'NO', 'DEPENDS'] as const
export type Vote = (typeof choices)[number]

/** Only older recorded answers had a vote line. A live message is the member’s own text. */
export function vote(answer: TeamAnswer) {
  if (answer.session || answer.state !== 'done' || !answer.text) return
  const first = answer.text.split(/\r?\n/, 1)[0].trim()
  return choices.find((choice) => choice === first)
}

export const pending = (a: TeamAnswer) =>
  a.state === 'working' || a.state === 'sending' || a.state === 'queued'

/** One status per member, even with several messages in the same session. */
export function activeReplies(rounds: TeamQuestion[]) {
  const active = new Map<string, TeamAnswer>()
  for (const round of rounds)
    for (const answer of round.answers) {
      if (!pending(answer) || (answer.state === 'queued' && !answer.waiting)) continue
      const existing = active.get(answer.member)
      if (!existing || answer.waiting || (!existing.waiting && answer.state === 'working'))
        active.set(answer.member, answer)
    }
  return [...active.values()]
}

/** The sidebar uses the first status. The open chat shows them all in one bubble. */
export function activityGroups(active: TeamAnswer[]) {
  if (!active.length) return []
  const typing = active.filter((a) => !a.waiting && a.state === 'working')
  const groups = [
    { key: 'questions.waiting', answers: active.filter((a) => a.waiting), dots: false },
    { key: 'questions.typing', answers: typing, dots: true },
    {
      key: 'questions.sending',
      answers: active.filter((a) => !a.waiting && a.state === 'sending'),
      dots: !typing.length,
    },
  ] as const
  return groups.filter((group) => group.answers.length)
}

export function voters(answers: TeamAnswer[]) {
  const groups: Record<Vote, TeamAnswer[]> = { YES: [], NO: [], DEPENDS: [] }
  for (const answer of answers) {
    const side = vote(answer)
    if (side) groups[side].push(answer)
  }
  return groups
}

/** Select the longest literal name after @. Ignore email addresses and prefixes of other words. */
function parseMentions(text: string, members: TeamMember[]) {
  const found: { start: number; end: number; id: string }[] = []
  let unknown = false
  if (!text.includes('@')) return { found, unknown }
  const body = text.toLowerCase()
  const choices = members
    .map((m) => ({ id: m.id, name: m.name.toLowerCase() }))
    .sort((a, b) => b.name.length - a.name.length)
  for (const at of body.matchAll(/(?:^|[^\p{L}\p{M}\p{N}_.@-])@/gu)) {
    const start = at.index + at[0].length
    const match = choices.find(
      ({ name }) =>
        body.startsWith(name, start) &&
        !/^[\p{L}\p{M}\p{N}_-]/u.test(body.slice(start + name.length)),
    )
    if (match)
      found.push({
        start: start - 1,
        end: start + match.name.length,
        id: match.id,
      })
    else if (/^[\p{L}\p{M}\p{N}_-]*(?:$|[\s.,:;!?)])/u.test(body.slice(start))) unknown = true
  }
  return { found, unknown }
}

export function mentionRanges(text: string, members: TeamMember[]) {
  return parseMentions(text, members).found
}

export function addressed(text: string, members: TeamMember[]) {
  const { found, unknown } = parseMentions(text, members)
  return { targets: [...new Set(found.map((m) => m.id))], unknown }
}

export function mentions(text: string, members: TeamMember[]) {
  return addressed(text, members).targets
}
export function plan(
  project: Pick<View, 'client' | 'available'>,
  members: TeamMember[],
  who?: string[],
) {
  const names = who && new Set(who)
  const selected = names ? members.filter((m) => names.has(m.id)) : members
  const skipped = selected.filter((m) => !isHere(project, m.client ?? project.client))
  return { selected, skipped, count: selected.length - skipped.length }
}

export type Plan = ReturnType<typeof plan>

/** The first question owns the thread. New answers and later rounds can change its list position. */
export function threads(history: TeamQuestion[], setup = false) {
  const groups = new Map<string, TeamQuestion[]>()
  for (const round of history) {
    if (setup ? round.mode !== 'describe' || !round.live : round.mode === 'describe') continue
    // It stands beside the work that it is about.
    if (round.work) continue
    const id = round.parent ?? round.id
    const list = groups.get(id) ?? []
    list.push(round)
    groups.set(id, list)
  }
  for (const [id, list] of groups) {
    list.sort((a, b) => Number(b.id === id) - Number(a.id === id) || a.at - b.at)
  }
  return groups
}

/** Never inherit a directed attachment when the next message widens the audience. */
export function filesOf(history: TeamQuestion[], id?: string, recipients?: TeamMember[]) {
  const rounds = id ? threads(history).get(id) : undefined
  const last = rounds?.findLast((round) => round.mode === 'ask')
  if (!last?.files?.length) return []
  if (recipients) {
    const previous = new Set(last.answers.filter((a) => a.state !== 'skipped').map((a) => a.member))
    if (recipients.some((m) => !previous.has(m.id))) return []
  }
  return last.files
}
export function plainTitle(line: string) {
  return line
    .replace(/^[\s>#\u2022*-]+/, '')
    .replace(/[*_\x60]{2}/g, '')
    .trim()
    .slice(0, 150)
}

/** Keep Markdown intact, including a list or code fence that starts on the first line. */
export function answerContent(answer: TeamAnswer) {
  const text = answer.text?.trim() ?? ''
  const lines = text.split(/\r?\n/)
  if (vote(answer)) lines.shift()
  return lines.join('\n').trim()
}

/** Promote a short opening line when drafting a task. */
export function answerText(answer: TeamAnswer) {
  const body = answerContent(answer)
  const heading = body.split('\n', 1)[0]
  return heading && heading.length <= 150
    ? { heading: plainTitle(heading), body: body.slice(heading.length).trim() }
    : { heading: '', body }
}

/** Extract only explicit list items. A person reviews and can edit every proposed task first. */
export function suggestions(text: string) {
  const unique = new Set<string>()
  for (const line of text.split(/\r?\n/)) {
    const bullet = /^\s*(?:[-*•]|\d+[.)])\s+(?:\[[ xX]\]\s*)?(.+)$/u.exec(line)
    if (!bullet) continue
    const title = plainTitle(bullet[1])
    if (title) unique.add(title)
    if (unique.size >= 12) break
  }
  return [...unique]
}

export type ChatLine = {
  key: string
  round: TeamQuestion
  answer?: TeamAnswer
  at: number
  showContext?: boolean
}

/** Orders independent replies by delivery time. Old data falls back to its original order. */
export function timeline(rounds: TeamQuestion[]) {
  const lines: ChatLine[] = []
  for (const round of rounds) {
    lines.push({ key: round.id, round, at: round.at })
    for (const answer of round.answers) {
      if (
        (answer.state === 'working' && answer.partial) ||
        (!pending(answer) && answer.state !== 'quiet' && answer.state !== 'continued')
      )
        lines.push({
          key: round.id + '/' + answer.member,
          round,
          answer,
          at: answer.at ?? round.at,
        })
    }
  }
  lines.sort((a, b) => a.at - b.at)
  // A slower teammate can answer an older message after a newer one was sent.
  let latest: TeamQuestion | undefined
  for (const line of lines) {
    if (!line.answer) latest = line.round
    else if (latest !== line.round && line.round.mode === 'ask') line.showContext = true
  }
  return lines
}
