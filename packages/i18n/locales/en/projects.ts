export const projects = {
  unreadable: 'Could not read project',
  subtitle: 'Each project has a folder of its own.',
  addHint: 'Choose a project folder',
  sessions: 'Sessions',
  openNamed: 'Open {name}',
  startSession: 'Start a session',
  run: 'Run',
  more: 'More for {name}',
  folderGone: 'Folder is missing',
  folderGoneAt: 'The folder of this project is missing:',
  folderGoneBody:
    'It was deleted, moved or renamed, or its drive is not connected. Put it back in the same place, and the project works again. What the project has learned is still here.',
  remove: 'Delete project',
  removeTitle: 'Delete {name}?',
  removeLearned: {
    one: 'The project forgets what it has learned: {count} rule or skill. This cannot be undone.',
    other: 'The project forgets what it has learned: {count} rules and skills. This cannot be undone.',
  },
  removeSettings: 'The settings and the history of this project in Fledgent are deleted for good.',
  removeEnds: {
    one: '{count} session that runs in Fledgent ends. You can continue it later.',
    other: '{count} sessions that run in Fledgent end. You can continue them later.',
  },
  removeProfile: 'The profile that Fledgent wrote for the agent is removed from the folder:',
  removeKeeps: 'Your folder stays as it is, with all other files:',
  removeTalks: 'Your clients keep their conversations.',
} as const
