import { workflow } from './workflow'

export const storeScreenshots = workflow({
  id: 'store-screenshots',
  group: 'design',
  tools: ['repo-images', 'repo-color'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'browser', need: 'must' },
  ],
  task: 'Turn real app captures into localized screenshot sets for selected devices and storefronts.',
  deliver: ['Device and locale folders', 'Editable caption layouts', 'A missing-size report'],
  verify:
    'Check pixel sizes, order, real screen content, text clipping and locale coverage. Keep the result offline.',
})
