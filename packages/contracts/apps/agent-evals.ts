import { workflow } from './workflow'

export const agentEvals = workflow({
  id: 'agent-evals',
  group: 'software',
  tools: ['repo-csv', 'repo-calc', 'repo-tests', 'repo-traces'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'git', need: 'nice' },
  ],
  task: 'Build a set of repeatable tasks and expected outcomes to compare prompt, model or tool changes.',
  deliver: ['A reusable task set', 'A local scoring script', 'Failures with input and output traces'],
  verify:
    'Include known failures, repeated runs and human review where several answers are valid. Report cost when available.',
})
