export const features = {
  count: '{on} of {all} on',
  none: 'All off',
  good: 'Benefit',
  limit: 'Good to know',
  openMap: 'Open the tool map',
  openTasks: 'Open the board',

  demand: 'MCP & Skills Optimization',
  demandAbout:
    'A session gets your MCP servers and skills when it needs them, and not all of them at its start.',
  demandGood:
    'Less to read before each answer. The more servers and skills you have, the more it helps.',
  demandSafe: 'Nothing is moved: your servers, skills and settings stay where they are.',
  demandLimit:
    'What your client has special rules for, it goes on loading itself. An approval in the client can count for all servers that come this way.',
  demandOn: 'Sessions load MCP servers and skills when they need them.',
  demandOff: 'Each client loads its MCP servers and skills itself.',
  servers: { one: '{count} server', other: '{count} servers' },
  skills: { one: '{count} skill', other: '{count} skills' },
  whenNeeded: '{what} when needed',
  atStart: '{what} from the start',

  freehand: 'Built-in Tool Optimization (Freehand)',
  freehandAbout:
    'One Bash tool does the work of the client’s own tools for files, search, commands and web pages.',
  freehandGood: 'Fewer tool descriptions in each request.',
  freehandRisk:
    'Commands run in the real folder with your rights, outside the sandbox of the client. It still asks you by its own rules.',
  freehandLimit: 'Tools that Bash cannot replace stay, such as web search and plan mode.',
  freehandOn: 'One Bash tool replaces the client’s own tools where it can.',
  freehandOff: 'The client uses its own tools.',
} as const
