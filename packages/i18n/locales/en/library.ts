export const library = {
  undo: 'Undo',
  noSkills:
    "No skills yet. Create one from the repo's documents, or learn which commands to use from finished sessions.",
  noRules: 'Approve a proposal to add a convention for this repo.',
  removeRule: 'Remove convention',
  commands: 'Suggested commands',
  commandCount: { one: '{count} command', other: '{count} commands' },
  pinHint: 'It then stays, also when the sessions change.',
  passed: 'Sessions in which it passed',
  failed: 'Sessions in which it failed',
  commandsHint:
    'Up to 3 commands are added automatically, each with 2 or more successful sessions and no recorded failure.',
  automatic: 'Learned',
  pinned: 'Pinned',
  outside: 'Not in profile',
  pin: 'Pin command',
  restoreTitle: 'Restore the previous version?',
  restoreBody:
    'This replaces the current conventions, skills and suggested commands with the previous saved version. Installed profiles are updated if their files were not edited.',
  restore: 'Restore',
} as const
