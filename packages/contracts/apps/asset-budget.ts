import { workflow } from './workflow'

export const assetBudget = workflow({
  id: 'asset-budget',
  group: 'models',
  tools: ['repo-images', 'repo-calc', 'repo-size'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'browser', need: 'nice' },
  ],
  task: 'Audit a folder of existing GLBs against mobile and desktop size targets. Create alternate copies and a visual comparison.',
  deliver: ['An asset size report', 'Mobile and desktop variants', 'A side-by-side visual review'],
  verify:
    'Compare bytes, materials, animation names and reference views before and after each optimization.',
})
