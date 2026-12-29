/** What the commands print besides their answers and errors. */
export const command = {
  openLink: 'Open the link above in your browser.',
  passcode: 'Unlock MCP for this session · Passcode: ',
  memory_none: 'There are no notes yet.',
  memory_noHit: 'No note has all of these words.',
  memory_more: {
    one: 'And {count} more. Use other words to find it.',
    other: 'And {count} more. Use other words to find them.',
  },
  memory_byUser: 'by the user',
  memory_byClient: 'by {client}',
  memory_bySession: 'by {client} in session {session}',
  memory_links: 'Leads to: {names}',
  memory_back: 'Named in: {names}',
  memory_hidden: 'A password or key in it is not shown.',
  memory_saved: 'Saved as {name}. Every client of this project knows it from now on.',
  memory_changed: 'Changed {name}. The earlier version is kept for 30 days.',
  memory_removed: 'Removed {name}. The user can restore it for 30 days.',
} as const
