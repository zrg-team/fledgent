import { workflow } from './workflow'

export const desktopApp = workflow({
  id: 'desktop-app',
  group: 'software',
  tools: ['repo-color', 'repo-svg', 'repo-rust'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'cargo', need: 'must' },
  ],
  task: 'Build a desktop project with native file dialogs, app settings and a local package for a named target system.',
  deliver: ['A desktop project', 'Local file and settings handling', 'A build and smoke-test guide'],
  verify:
    'Install in an isolated test environment, save and reopen a sample file. State signing and distribution limits.',
})
