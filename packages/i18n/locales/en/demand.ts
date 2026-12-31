export const demand = {
  turnOn: 'Turn on the optimization',
  direct: 'MCP & Skills Optimization is off, so each client starts these servers itself.',
  directTools: {
    one: 'The description of {count} tool can then be in every request. Turn off what this project does not need.',
    other:
      'The descriptions of {count} tools can then be in every request. Turn off what this project does not need.',
  },
  waits: '{names} only works with MCP & Skills Optimization, so it waits.',
  turnThemOff: { one: 'Turn this server off', other: 'Turn these servers off' },
  some: {
    one: '{count} server only works with MCP & Skills Optimization, so it waits.',
    other: '{count} servers only work with MCP & Skills Optimization, so they wait.',
  },
  refuses:
    '{client} has a rule that does not allow the server of Fledgent. So it loads its servers and skills itself.',
  sharedOnly:
    'This project started before this was a feature of its own, so its sessions only get the servers you turned on for all clients. Servers that only {client} has are left out.',
  useOwn: 'Use those as well',

  parts: 'Servers or skills',
  find: 'Find a server or skill',
  moreSkills: 'Discover skills',
  noneFound: 'Nothing found',
  noServers: 'Sessions with {client} have no MCP server',
  noSkills: '{client} has no skill here',
  colWay: 'In a session',
  why: 'Reason',
  useHere: 'Use in this project',

  way_demand: 'When needed',
  way_client: 'Loaded by {client}',
  way_given: 'Given at the start',
  way_bound: 'Waits',
  way_off: 'Off',
  sum_off: { one: '{count} off', other: '{count} off' },

  server_demand: 'A session looks its tools up when it needs them.',
  server_client: '{client} starts it with each session.',
  server_given: 'Fledgent gives it to {client} at the start of each session.',
  server_bound: 'It only works with MCP & Skills Optimization.',
  server_off: 'Sessions of this project go without it.',
  skill_demand: 'A session reads it when it needs it.',
  skill_client: '{client} lists it itself.',
  skill_given: 'Fledgent gives it to {client} at the start of each session.',
  skill_bound: 'It only works with MCP & Skills Optimization.',
  skill_off: 'Sessions of this project go without it.',
  inSession: 'What a session does',
  toServers: 'Open MCP',
  toSkills: 'Open Skills',
  noneHere: 'Sessions with {client} do not get this server.',
  noneSkill: 'Sessions with {client} do not get this skill.',

  givenNote: 'What is given at the start comes from Fledgent, for each session anew.',
  asksItself: '{client} decides about this one and asks you.',
  ownRules: '{client} has a rule for this skill, and only {client} can keep to it.',
  ownSettings: 'It uses something that only {client} can do.',
  readsSkills: '{client} already reads a skill only when it needs it.',

  doWithout: { one: 'Turn off {count} skill', other: 'Turn off {count} skills' },
  saves: 'Not used in this project. Saves about {tokens} tokens in each session.',
  untouched:
    'A switch here counts for new sessions of this project. The settings and files of {client} stay as they are.',
  elsewhere: {
    one: '{count} more server is only in another client. Share it on the MCP page.',
    other: '{count} more servers are only in other clients. Share them on the MCP page.',
  },
} as const
