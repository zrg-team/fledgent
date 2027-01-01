/** What is true for this client only. For the others there is a general text, see `ownText` in lib/clients.ts. */
export const claude = {
  remembers: 'One folder of notes per project',
  memory:
    'Claude Code writes a note whenever it learns something, and keeps the notes of each project apart. A session starts with the first 200 lines of the list and opens a note when it needs it. Rules for all projects are read in every folder.',
  packed: 'Claude Code deletes sessions after 30 days by default, and compressed ones stay.',
  get_claude: 'Included in Pro, Max, Ultra, Team and Enterprise, but not in the free plan',
} as const
