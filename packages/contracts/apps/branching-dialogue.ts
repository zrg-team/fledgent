import { workflow } from './workflow'

export const branchingDialogue = workflow({
  id: 'branching-dialogue',
  group: 'games',
  tools: ['repo-graph', 'repo-html', 'repo-json'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'browser', need: 'must' },
  ],
  task: 'Turn a script into playable choices with flags, consequences and alternative endings. Preserve line IDs for translation.',
  deliver: [
    'A playable story page',
    'Editable scenes with stable line IDs',
    'A map of choices and endings',
  ],
  verify: 'Traverse each branch with sample states and report unreachable endings or unintended loops.',
})
