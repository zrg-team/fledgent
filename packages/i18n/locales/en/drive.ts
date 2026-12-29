/** What the terminal shows while a client answers the questions of a draft. */
export const drive = {
  title: 'Skill check with {client}',
  sends:
    'Each question goes to {client} in a fresh context outside the repo and uses the quota of your plan.',
  codex: 'Codex uses its default configuration and ignores config.toml.',
  unlimited: 'No call limit. The check ends by itself after at most {rounds} rounds.',
  limited: { one: 'At most {count} call.', other: 'At most {count} calls.' },
  agree: 'Type RUN to agree > ',
  round: { one: 'Round {round} · {count} question', other: 'Round {round} · {count} questions' },
  improve: 'Improve the text of the skill',
  question: 'Question {number}',
  expected: 'expected {command}',
  unchanged: 'No change suggested',
  score: 'Right commands in the sessions held back: {before}% → {after}%',
  better: {
    one: 'Done after {count} call. The project has the skill now.',
    other: 'Done after {count} calls. The project has the skill now.',
  },
  same: {
    one: 'Done after {count} call. The new text did not do better, so nothing changes.',
    other: 'Done after {count} calls. The new text did not do better, so nothing changes.',
  },
  saved: 'Finished rounds are saved. The next run goes on from there.',
} as const
