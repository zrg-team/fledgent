/** What is true for this client only. For the others there is a general text, see `ownText` in lib/clients.ts. */
export const codex = {
  remembers: 'One notebook for all projects',
  memory:
    'Codex goes through finished sessions in the background, with your plan, and writes one notebook. Each part of it says for which folders it counts. A session starts with a summary and looks up the rest. What you add waits as a note until Codex works it in.',
  tests: 'Codex uses its default configuration and ignores config.toml.',
  get_chatgpt: 'Included in Plus, Pro, Business, Edu and Enterprise',
} as const
