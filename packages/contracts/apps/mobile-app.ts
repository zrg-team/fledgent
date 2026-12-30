import { workflow } from './workflow'

export const mobileApp = workflow({
  id: 'mobile-app',
  group: 'software',
  tools: ['repo-color', 'repo-svg', 'repo-packages'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'git', need: 'nice' },
  ],
  task: 'Create a touch-first project for iOS and Android with native navigation and device testing.',
  deliver: ['React Native source', 'An editable navigation flow', 'A device test checklist'],
  verify: 'Check fresh start, navigation, keyboard and offline state on each available platform.',
})
