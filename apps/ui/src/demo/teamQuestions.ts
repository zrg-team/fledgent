import { clients, mainAgent } from '@fledgent/contracts'
import type { Client, TeamAnswer, TeamAsk, TeamBook, TeamQuestion } from '@fledgent/contracts'
import { createTranslator } from '@fledgent/i18n'
import { dropRun, sampleAnswer } from './runs'
import { sampleAbout, sampleMade, sampleSays } from './work'

type Request = Extract<TeamAsk, { op: 'teamAsk' | 'teamForget' | 'teamStop' }>
const sides = ['YES', 'NO', 'DEPENDS'] as const
const roles = ['builder', 'tester', 'reviewer']

/** Only the browser demo uses these canned examples. No member prompts or notes are read. */
export function sampleQuestions(
  q: Request,
  book: TeamBook,
  client: Client = clients[0]!,
  defer = false,
) {
  if (q.op === 'teamStop') return book.questions
  if (q.op === 'teamForget')
    return book.questions.filter((round) => {
      if (round.id !== q.key && round.parent !== q.key) return true
      for (const answer of round.answers) if (answer.run) dropRun(answer.run)
      return false
    })
  const t = createTranslator(q.locale)
  const round: TeamQuestion = {
    id: q.key,
    at: book.questions.find((row) => row.id === q.key)?.at ?? Date.now(),
    text: q.text,
    mode: q.mode,
    parent: q.parent,
    files: q.files,
    work: q.work && sampleAbout(q.id, q.work),
    answers: [],
  }
  function add(answer: TeamAnswer) {
    if (
      (!defer || round.mode === 'describe') &&
      (answer.state === 'done' || answer.state === 'quiet')
    )
      answer.run = sampleAnswer(q.id, round, answer)
    round.answers.push(answer)
  }
  if (q.mode === 'describe') {
    round.live = !!q.draft
    round.initial = q.draft?.current
    round.editing = q.draft?.editing
    const prompt = t('questions.samplePrompt', { role: q.text }).slice(0, 4000)
    const current = q.draft?.current
    const sample: import('@fledgent/contracts').TeamSuggestion & {
      reply: string
    } = current
      ? {
          reply: t('team.sampleEdit'),
          prompt: [current.prompt, q.text].join('\n').slice(0, 4000),
        }
      : {
          reply: t('team.sampleReply'),
          role: 'reviewer',
          prompt: t('team.sampleInstructions'),
          look: { hat: 'cap', top: '#4b78d8' },
          always: [t('team.sampleRule')],
          servers: { right: 'look' },
          skills: { own: ['review-by-weight', 'read-like-a-stranger'] },
          memory: { notes: [t('team.sampleNote')] },
        }
    const { reply, ...suggestion } = sample
    add({
      member: 'draft',
      name: t('questions.sample'),
      client,
      state: 'done',
      text: q.draft ? reply : prompt,
      suggestion: q.draft ? suggestion : undefined,
    })
  } else if (round.work) {
    const member = book.members.find((m) => m.id === q.members[0])
    add({
      member: member?.id ?? mainAgent,
      name: member?.name ?? t('terminals.mainAgent'),
      client: q.client ?? member?.client ?? client,
      state: 'done',
      text: t(sampleSays(round)),
    })
  } else {
    const ids = new Set(q.members)
    for (const [index, m] of book.members.entries()) {
      if (!ids.has(m.id)) continue
      const who = { member: m.id, name: m.name, client: m.client ?? client }
      if (q.skipped?.includes(m.id)) {
        add({ ...who, state: 'skipped', text: 'unavailable' })
        continue
      }
      const role = roles.indexOf(m.role)
      const side = sides[role < 0 ? index % sides.length : role]
      // A sample where only the tester has a useful contribution.
      if (q.mode === 'ask' && ids.size > 1 && /keyboard|bàn phím/iu.test(q.text) && side !== 'NO') {
        add({ ...who, state: 'quiet' })
        continue
      }
      const lines = [
        q.parent && q.mode === 'ask' && /keyboard|bàn phím/iu.test(q.text)
          ? t('questions.sampleKeyboard')
          : t(`questions.sample${side}`),
      ]
      if (q.mode === 'discuss') lines.push(t('questions.sampleDiscuss'))
      const text = q.mode === 'summary' ? t('questions.sampleSummary') : lines.join('\n')
      add({ ...who, state: 'done', text })
    }
  }
  return [round, ...book.questions.filter((row) => row.id !== q.key)]
}

/** Only the offline preview needs a clock. Real conversations use the worker states verbatim. */
const handles = new Map<string, ReturnType<typeof setTimeout>>()
const keyOf = (round: TeamQuestion, member: string) => round.id + '/' + member
export function playSample(
  q: Request,
  read: () => TeamBook,
  publish: (rounds: TeamQuestion[]) => void,
  client?: Client,
) {
  let rounds = sampleQuestions(q, read(), client, true)
  if (q.op === 'teamAsk' && q.mode !== 'describe') {
    const first = rounds[0]
    first.answers = first.answers.map((a, index) => {
      if (a.state === 'skipped') return a
      const key = keyOf(first, a.member)
      handles.set(
        key,
        setTimeout(
          () => {
            handles.delete(key)
            const done = { ...a, at: Date.now(), made: sampleMade(q.id, first) }
            done.run = sampleAnswer(q.id, first, done)
            publish(
              read().questions.map((row) =>
                row.id !== first.id
                  ? row
                  : {
                      ...row,
                      answers: row.answers.map((b) => (b.member === a.member ? done : b)),
                    },
              ),
            )
          },
          [950, 2250, 1620][index % 3],
        ),
      )
      return {
        member: a.member,
        name: a.name,
        client: a.client,
        state: 'working',
      }
    })
  } else if (q.op !== 'teamAsk') {
    for (const round of read().questions) {
      if (round.id !== q.key && !(q.op === 'teamForget' && round.parent === q.key)) continue
      for (const a of round.answers) {
        const key = keyOf(round, a.member)
        clearTimeout(handles.get(key))
        handles.delete(key)
      }
    }
    if (q.op === 'teamStop')
      rounds = rounds.map((r) =>
        r.id !== q.key
          ? r
          : {
              ...r,
              answers: r.answers.map((a) =>
                a.state === 'working' || a.state === 'queued'
                  ? { ...a, state: 'stopped', at: Date.now() }
                  : a,
              ),
            },
      )
  }
  publish(rounds)
}
