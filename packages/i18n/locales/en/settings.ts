export const settings = {
  reading: 'Reading sessions',
  appSubtitle: 'Applies to the whole app on this machine.',
  languageHint: 'For every page and message.',
  vaultHint: 'One passcode protects the MCP keys of all projects.',
  aboutMe: 'About me',
  creator: 'I’m @{author}, the creator of Fledgent.',
  githubProfile: 'GitHub profile',
  background: 'Read sessions in the background',
  backgroundHint: 'Learns from conventions and command results. No model is called.',
  source: 'Whose sessions',
  sourceHint: 'Only sessions that belong to this repo are read.',
  interval: 'Read at least every',
  sessionsHere: 'Sessions in this repo',
  lastRead: 'Sessions last read {time}',
  intervalHint:
    'Sessions are also read when you open this project or its Running tab, when a session finishes its work, and before the project learns.',
  prepare: 'Prepare SkillOpt-Sleep',
  prepareHint:
    'While sessions are read in the background, collects new ones and waits for your confirmation before sending requests.',
  skipped: { one: '{count} session skipped.', other: '{count} sessions skipped.' },
  unread: 'Could not read {clients}.',
  localHistory: 'Everything stays on this computer.',
  profilesHint: 'Starting the agent with a client saves its profile there.',
  profiles: 'Profiles in this repo',
  storageNotice:
    'SQLite stores conventions, commands and hashed session IDs. A pending check run may also keep short prompts and replies. Review the data before sending it to a client.',
  sourceMissing: 'Source missing',
} as const
