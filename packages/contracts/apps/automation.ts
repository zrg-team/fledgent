import { workflow } from './workflow'

export const automation = workflow({
  id: 'automation',
  group: 'software',
  tools: ['repo-graph', 'repo-csv', 'repo-json'],
  programs: [{ id: 'node', need: 'must' }],
  task: 'Connect a trigger, transformations and actions into an importable workflow with sample inputs, explicit failure paths and retries.',
  deliver: ['Inactive workflow JSON', 'Sample events and expected outputs', 'A retry and error path'],
  verify:
    'Replay the same event twice and simulate a failure. Use mock destinations and keep live triggers disabled.',
})
