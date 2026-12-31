/** What the simulated computer has on it. The numbers and the wording are the ones of the app's own sample. */
Fl.computer = (() => {
  // Different, missing and skipped, for each kind of thing. `guess`: nothing shows which one is right.
  const found = [
    { name: 'shop-web', sessions: 102, used: 'today', who: [0, 1, 2], things: 56, gaps: { instructions: [6, 3, 1], skills: [1, 2, 0], servers: [1, 1, 0] }, memories: 55, part: 73, guess: 3, stay: 1 },
    { name: 'client-portal', sessions: 1340, used: 'yesterday', who: [0, 1, 2], things: 612, gaps: { instructions: [176, 8, 1], skills: [1, 40, 0], servers: [2, 15, 0] }, memories: 148, part: 60, guess: 96, stay: 3 },
    { name: 'marketing-site', sessions: 68, used: '2 days ago', who: [0, 2], things: 31, gaps: { instructions: [1, 0, 0], skills: [0, 0, 0], servers: [0, 0, 0] }, memories: 12, part: 97, guess: 0, stay: 0 },
    { name: 'design-kit', sessions: 41, used: '6 days ago', who: [0, 1], things: 24, gaps: { instructions: [1, 0, 0], skills: [0, 1, 0], servers: [0, 0, 0] }, memories: 9, part: 92, guess: 1, stay: 0 },
    { name: 'booking-api', sessions: 57, used: '9 days ago', who: [1, 0], things: 38, gaps: { instructions: [0, 0, 0], skills: [0, 0, 0], servers: [0, 0, 0] }, memories: 14, part: 100, guess: 0, stay: 0 },
    { name: 'mobile-app', sessions: 33, used: '14 days ago', who: [0, 1, 2], things: 27, gaps: { instructions: [2, 1, 0], skills: [0, 1, 0], servers: [0, 0, 0] }, memories: 6, part: 85, guess: 1, stay: 0 },
    { name: 'support-bot', sessions: 12, used: '23 days ago', who: [2], things: 19, gaps: { instructions: [0, 1, 0], skills: [0, 0, 0], servers: [0, 0, 0] }, memories: 4, part: 95, guess: 0, stay: 0 },
    { name: 'data-import', sessions: 8, used: '31 days ago', who: [1], things: 14, gaps: { instructions: [0, 0, 0], skills: [0, 0, 0], servers: [0, 1, 0] }, memories: 2, part: 93, guess: 0, stay: 0 },
    { name: 'docs-site', sessions: 19, used: '2 months ago', who: [0, 2], things: 22, gaps: { instructions: [1, 1, 0], skills: [0, 0, 0], servers: [0, 0, 0] }, memories: 5, part: 91, guess: 0, stay: 0 },
  ]
  /** The folder window. Whoever looks around finds a few old acquaintances. */
  const places = [
    { name: 'Projects', icon: 'folder', list: [...found.map((f) => [f.name, f.used]), ['bakery-orders', '3 months ago'], ['final_final_v2', '8 months ago', 'Final. This time for real?'], ['todo-app-17', '1 year ago', 'Number 17 is the one. We believe in you.'], ['space-game', '2 years ago', 'You never finished it. The Bits would love to.']] },
    { name: 'Desktop', icon: 'monitor', list: [['New folder', 'today', 'A classic.'], ['New folder (2)', 'today', 'The sequel.'], ['important', '5 months ago', 'Last opened five months ago. Sure it is important?'], ['piggy-bank', '4 days ago']] },
    { name: 'Documents', icon: 'file-text', list: [['thesis-notes', '3 weeks ago', 'The Bits promise to cite their sources.'], ['taxes-2026', '9 months ago', 'Brave. Very brave.'], ['band-songs', '6 weeks ago']] },
    { name: 'Downloads', icon: 'download', list: [['cat-pictures', 'today', 'The team would like to see this one, too.'], ['node_modules', '1 year ago', '1.4 GB of other people’s code. The Bits are packing helmets.'], ['holiday-photos', '5 months ago']] },
  ]
  /** A folder nobody has compared yet still has an answer. */
  function lookAt(name) {
    const known = found.find((f) => f.name === name)
    if (known) return known
    let n = 7
    for (const c of name) n = (n * 31 + c.charCodeAt(0)) % 9973
    const differ = 2 + (n % 6),
      lack = 1 + (n % 4),
      gaps = { instructions: [differ, lack, 0], skills: [0, 1 + (n % 2), 0], servers: [0, n % 2, 0] },
      all = differ + lack + 1 + (n % 2) * 2,
      things = 24 + (n % 40)
    return { name, sessions: 5 + (n % 60), used: 'today', who: [0, 1, 2], things, gaps, memories: 3 + (n % 25), part: Math.round((1 - all / things) * 100), guess: 1 + (n % 2), stay: 0 }
  }
  const areas = ['instructions', 'skills', 'servers']
  const sum = (f) => areas.reduce((n, a) => n + f.gaps[a][0] + f.gaps[a][1] + f.gaps[a][2], 0)

  /** What the clients see differently. `says`: for each of the three clients its answer and where it stands. */
  const talks = [
    {
      area: 'instructions', ask: 'Install packages with …?', link: 'ask',
      says: [['npm', 'CLAUDE.md · line 3 · 7 months ago'], ['pnpm', 'AGENTS.md · line 4 · 3 months ago'], ['pnpm', 'AGENTS.md · line 4 · 3 months ago']],
      hint: ['pnpm', 'Your project uses it'], learned: 'Install packages with pnpm',
    },
    {
      area: 'skills', ask: 'Who has the skill release-notes?', link: 'good',
      says: [[null, 'I do not have it.'], ['I have it.', '.agents/skills · 5 months ago'], ['I have it.', '.agents/skills · 5 months ago']],
      hint: ['All get it', 'Nobody says otherwise'], learned: 'Skill release-notes',
    },
    {
      area: 'servers', ask: 'Who has the MCP server shop-db?', link: 'good',
      says: [[null, 'I do not have it.'], [null, 'I do not have it.'], ['I have it.', 'Settings of this client']],
      hint: ['All get it', 'Nobody says otherwise'], learned: 'MCP server shop-db',
    },
    {
      area: 'instructions', ask: 'We release on …?', link: 'ask', newer: 0,
      says: [['Tuesday', 'CLAUDE.md · line 8 · 3 days ago'], ['Thursday', 'AGENTS.md · line 9 · 3 months ago'], ['Thursday', 'AGENTS.md · line 9 · 3 months ago']],
      hint: ['Tuesday', 'Best guess: newer, 3 days ago'], learned: 'We release on Tuesday',
    },
    {
      area: 'instructions', ask: 'Who knows this: “Ask before you add a package”?', link: 'good',
      says: [['I know it.', 'CLAUDE.md · line 15 · 7 months ago'], [null, 'I have never heard of it.'], [null, 'I have never heard of it.']],
      hint: ['All get it', 'Nobody says otherwise'], learned: 'Ask before you add a package',
    },
  ]
  /** The list of everything. Kind, name, what each client has, what counts, and whether nothing proves it. */
  const rows = [
    ['instructions', 'Install packages with …?', 'npm', 'pnpm', 'pnpm', 'pnpm'],
    ['instructions', 'Run the tests with …?', 'npm test', 'pnpm test', 'pnpm test', 'pnpm test'],
    ['instructions', 'The app runs on port …?', '3000', '5173', '5173', '5173'],
    ['instructions', 'We use Node …?', '20', '24', '24', '24'],
    ['instructions', 'We release on …?', 'Tuesday', 'Thursday', 'Thursday', 'Tuesday', 1],
    ['instructions', 'Comments are in …?', 'English', 'German', 'German', 'German', 1],
    ['skills', 'deploy', '2 days ago', '5 months ago', '2 days ago', '2 days ago', 1],
    ['servers', 'sentry', '1.9.2', '2.4.0', '2.4.0', ''],
    ['instructions', 'Ask before you add a package', 1, 0, 0],
    ['instructions', 'One file for each part of the page', 1, 0, 0],
    ['instructions', 'Never print what is in .env', 0, 1, 1],
    ['instructions', 'docs/style.md', 1, 0, 0],
    ['skills', 'release-notes', 0, 1, 1],
    ['skills', 'add-product', 1, 0, 1],
    ['servers', 'shop-db', 0, 0, 1],
  ]
  const examples = ['A trip planner for families. Phones come first.', 'A small shop for old books, in English and German.', 'A robot that waters my plants and tells bad jokes.']
  /** What counts in other projects of this person. */
  const usual = ['Ask before you delete anything', 'Write a failing test before the fix', 'Use pnpm for test commands', 'Phones come first', 'Plain words, no buzzwords']
  return { found, places, lookAt, sum, areas, talks, rows, examples, usual }
})()
