import { workflow } from './workflow'

export const folderCleanup = workflow({
  id: 'folder-cleanup',
  group: 'software',
  tools: ['repo-csv', 'repo-files', 'repo-duplicates', 'repo-size'],
  programs: [{ id: 'python', need: 'must' }],
  task: 'Plan a reversible reorganization across arbitrary files with destinations, conflicts, duplicates and an undo manifest.',
  deliver: ['An old-to-new path list', 'Collisions and duplicate candidates', 'A reversible move plan'],
  verify:
    'Handle case-insensitive clashes and same-size different files. Keep the preview free of changes.',
})
