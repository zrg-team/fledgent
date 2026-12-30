import { workflow } from './workflow'

export const releaseNotes = workflow({
  id: 'release-notes',
  group: 'software',
  tools: ['repo-graph', 'repo-links', 'repo-git', 'repo-changelog', 'repo-diff'],
  programs: [{ id: 'git', need: 'nice' }],
  task: 'Read the changes between two releases, account for reverts and produce a user-facing update plus a traceable review list.',
  deliver: ['A public draft', 'An upgrade checklist', 'Evidence for each change'],
  verify:
    'Trace every claim to a landed change. Keep uncertain rollouts separate and leave releases unpublished.',
})
