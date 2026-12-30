import { workflow } from './workflow'

export const designTokens = workflow({
  id: 'design-tokens',
  group: 'design',
  tools: ['repo-color', 'repo-svg', 'repo-html', 'repo-design', 'repo-css'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'browser', need: 'must' },
  ],
  task: 'Turn a brand palette and interface examples into named colors, spacing and type values for multiple themes.',
  deliver: ['Design token JSON', 'CSS variables for both themes', 'A component comparison page'],
  verify:
    'Resolve aliases, catch missing values and test the same components across light and dark themes.',
})
