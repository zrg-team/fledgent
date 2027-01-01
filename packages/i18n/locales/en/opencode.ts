/** What is true for this client only. For the others there is a general text, see `ownText` in lib/clients.ts. */
export const opencode = {
  remembers: 'No memory, only instructions',
  memory:
    'OpenCode writes nothing by itself. A session starts with its AGENTS.md for all projects and the one in the folder. What you add here, Fledgent writes into the file for all projects or tells the sessions of a project.',
  get_other:
    'Works with GitHub Copilot, Google, Azure, Amazon Bedrock and local models. Some providers need their own key',
} as const
