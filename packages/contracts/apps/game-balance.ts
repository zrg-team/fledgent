import { workflow } from './workflow'

export const gameBalance = workflow({
  id: 'game-balance',
  group: 'games',
  tools: ['repo-csv', 'repo-calc', 'repo-benchmarks'],
  programs: [
    { id: 'python', need: 'must' },
    { id: 'browser', need: 'nice' },
  ],
  task: 'Turn progression tables into a simulator with editable costs and rewards. Show typical and slow unlock times.',
  deliver: [
    'Editable reward table',
    'Unlock time curves by strategy',
    'A list of stalls and impossible upgrades',
  ],
  verify:
    'Run the same seeds across changes, hand-check one case and count players who never unlock the item.',
})
