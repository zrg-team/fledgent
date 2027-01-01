export const grow = {
  allowMoreSkills: 'Allow more than 12 skills',
  paused: 'New skills wait for your OK.',
  pausedChoice: 'See the choice',
  title: 'Learn automatically',
  subtitle:
    'The project writes, updates and deletes without asking. To take a change back, use Undo on the Learned page.',
  check: 'Learn automatically',
  sessions: 'From sessions',
  documents: 'From files and folders',
  sessionsHint:
    'Writes, updates and deletes conventions and skills. Your client tests new skills at most once a day, with up to {count} short questions from your plan.',
  documentsHint:
    'Watches these files and folders, and writes, updates and deletes skills by itself. Your client tests up to {count} skills a day, with about {calls} short questions from your plan. The project keeps only the skills that help. Add only documents you trust.',
  advanced: 'Advanced',
  watching: { one: 'Watching {count} file', other: 'Watching {count} files' },
  nothing: 'Nothing to watch yet.',
  reading: 'New sessions are read by themselves',
  testing: 'A new skill is tested in a moment',
  stopped: 'The background process is not running.',
  restart: 'Start again',
  lastChange: 'Last change {time}: {changes}',
  added: '{count} published',
  updated: '{count} updated',
  removed: '{count} deleted',
  left: {
    one: '{count} more section waits for a free place. Fledgent learns up to {most} skills automatically.',
    other:
      '{count} more sections wait for a free place. Fledgent learns up to {most} skills automatically.',
  },
  tag: 'auto',
  tagHint: 'The project wrote this and keeps it up to date',
  addedIn: 'Learned automatically in v{rev}',
  pageHint: 'The project keeps its skills in line with these files by itself.',
  removeHint: 'Removing a source also deletes the skills the project wrote from it.',
  limitTitle: 'No free place for another skill',
  draftNext:
    'Your client now tests the draft in the background. The project keeps the skill only if the answers are better with it.',
  quota: 'Skill tests use your plan: up to {count} short questions, at most once a day.',
} as const
