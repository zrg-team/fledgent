import { freehandServer, type ClientFile, type StepRow } from './types'

/** A sign of its own for each kind of step, and the name of the tool. */
const heads: Record<StepRow['act'], [sign: string, name: string]> = {
  run: ['$', ''],
  edit: ['←', 'Edit'],
  read: ['→', 'Read'],
  search: ['✱', 'Search'],
  web: ['%', 'WebFetch'],
  agent: ['◉', 'Task'],
  skill: ['→', 'Skill'],
  plan: ['☰', 'Todos'],
  ask: ['?', 'Question'],
  mcp: ['⚙', ''],
  wait: ['⚙', 'Wait'],
  other: ['⚙', ''],
}
/** Without the `mcp` that most clients put in front. */
const toolName = (server: string, tool: string) => server + '_' + tool
const bash = 'bash'

export const opencode = {
  id: 'opencode',
  name: 'OpenCode',
  logo: 'M4 3h16v18H4zM9 8h6v8H9z',
  color: { dark: '#d2789f', light: '#b5467f' },
  profile: '.opencode/agents/{name}.md',
  program: 'opencode',
  run: {
    models: ['openai/gpt-6.3-astra', 'anthropic/claude-sonnet-5-6', 'anthropic/claude-opus-5-6'],
    efforts: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'none'],
    provider: true,
    // In 2.6.7 --prompt can run on the built-in model before the resumed agent loads.
    promptAfterResume: true,
  },
  resume: '--session',
  keepsServersFor: 'folder',
  toolName,
  guide: { delivery: 'file', names: ['AGENTS.md', 'CLAUDE.md'], around: true },
  memory: { page: 'https://opencode.ai/v2/docs/instructions/' },
  /**
   * Recorded from the tool list that version 2.6.7 sent to a local stand-in for its model API, with
   * and without the configuration below.
   */
  freehand: {
    // Its own shell takes other arguments and can start PowerShell.
    bash,
    replaced: [
      { task: 'files', names: ['read', 'write', 'edit', 'patch'] },
      { task: 'find', names: ['glob', 'grep'] },
      { task: 'commands', names: ['shell'] },
      { task: 'web', names: ['webfetch'] },
    ],
    kept: [
      { task: 'websearch', names: ['websearch'] },
      { task: 'agents', names: ['subagent'] },
      { task: 'ask', names: ['question'] },
      { task: 'extras', names: ['execute'] },
    ],
    skill: 'skill',
    off: {
      tools: {
        config: {
          // `edit` also covers write and patch. `list` and `bash` are the names in older versions.
          permission: {
            read: 'deny',
            edit: 'deny',
            glob: 'deny',
            grep: 'deny',
            list: 'deny',
            bash: 'deny',
            shell: 'deny',
            webfetch: 'deny',
            [toolName(freehandServer, bash)]: 'ask',
          },
        },
      },
      strict: {
        config: {
          permission: { skill: 'deny' },
          /**
           * Version 2 only: it turns off every MCP server except the one of Fledgent, wherever it was
           * set up. An entry that only says `enabled: false` is not enough there, because it replaces
           * the whole entry and is then left out as incomplete.
           */
          policies: [
            { action: 'mcp.use', resource: '*', effect: 'deny' },
            { action: 'mcp.use', resource: freehandServer, effect: 'allow' },
          ],
        },
      },
    },
  },
  look: {
    signs: { ask: '', say: '', step: '', result: '' },
    head: ({ act }) => ({ sign: heads[act][0], name: heads[act][1] }),
    box: true,
    style: {
      '--tk-ask': 'var(--if-dark, #1e2224) var(--if-light, #eff1f1)',
      '--tk-code': 'var(--accent)',
      '--tk-bar': '3px solid var(--term-blue)',
      '--tk-step': 'var(--tk-dim)',
      '--tk-done': 'var(--tk-dim)',
      '--tk-result': '0',
    },
  },
} as const satisfies ClientFile
