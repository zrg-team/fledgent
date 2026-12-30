import { workflow } from './workflow'

export const playtestInbox = workflow({
  id: 'playtest-inbox',
  group: 'games',
  tools: ['repo-csv', 'repo-calc', 'repo-logs'],
  programs: [
    { id: 'python', need: 'must' },
    { id: 'browser', need: 'nice' },
  ],
  task: 'Turn feedback exports into tickets grouped by build, platform and symptom. Keep reproduction steps separate from player guesses.',
  deliver: [
    'Issue list by build and platform',
    'Anonymous links to the original reports',
    'A retest plan for each blocker',
  ],
  verify: 'Trace each blocker to source rows. Count one player repeating a bug only once.',
})
