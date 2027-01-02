import type { ClientFile, StepRow } from './types'

const verbs: Record<StepRow['act'], string> = {
  run: 'Ran',
  edit: 'Edited',
  read: 'Read',
  search: 'Searched',
  web: 'Searched',
  agent: 'Spawned',
  skill: 'Used',
  plan: 'Updated Plan',
  ask: 'Asked',
  mcp: 'Called',
  wait: 'Waited',
  other: 'Called',
}

export const codex = {
  id: 'codex',
  name: 'Codex',
  logo: 'M7 20c-4-2-7-8-4-12 2-4 7-6 11-5 6 1 10 9 6 14-2 3-7 6-13 3ZM7 9l3 3-3 3m6 0h4',
  color: { dark: '#8a7bf0', light: '#6a5bd8' },
  profile: '.agents/skills/{name}/SKILL.md',
  program: 'codex',
  run: {
    cached: true,
    models: ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'],
    efforts: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent', 'none'],
  },
  resume: 'resume',
  keepsServersFor: 'all',
  readsSkills: true,
  guide: { delivery: 'developer', names: ['AGENTS.md'] },
  memory: {
    page: 'https://learn.chatgpt.com/docs/customization/memories',
    writes: true,
    switches: true,
    later: true,
  },
  /**
   * Recorded from the tool list that version 0.180.0 sent to a local stand-in for its model API, with
   * and without the options below. It offers other tools to GPT-6 models than to GPT-5.5, and this
   * list has both.
   */
  freehand: {
    // Its own exec_command takes other arguments and can start PowerShell.
    bash: 'bash',
    replaced: [{ task: 'commands', names: ['exec_command', 'write_stdin'] }],
    kept: [
      { task: 'websearch', names: ['web_search'] },
      {
        task: 'agents',
        names: [
          'spawn_agent',
          'list_agents',
          'send_message',
          'followup_task',
          'wait_agent',
          'interrupt_agent',
          'list_agent_models',
        ],
      },
      { task: 'image', names: ['view_image'] },
      { task: 'patch', names: ['apply_patch'] },
      {
        task: 'helpers',
        names: [
          'exec',
          'wait',
          'sleep',
          'curr_time',
          'tool_search',
          'request_user_input_async',
          'send_message_to_user_async',
          'list_mcp_resources',
          'list_mcp_resource_templates',
          'read_mcp_resource',
        ],
      },
    ],
    off: {
      tools: { args: ['--disable', 'shell_tool', '--disable', 'unified_exec'] },
      // Plugins can bring in MCP servers that do not go through Fledgent.
      strict: { args: ['-c', 'features.plugins=false'] },
    },
  },
  look: {
    imageLabel: 'Generated image',
    signs: { ask: '›', say: '•', step: '•', result: '└' },
    head: ({ act }) => ({ name: verbs[act] }),
    sums: true,
    box: true,
    style: {
      '--tk-ask': 'var(--if-dark, #2a2e30) var(--if-light, #e9ecec)',
      '--tk-code': 'var(--wire)',
      '--tk-sign': 'var(--tk-dim)',
      '--tk-given': 'var(--tk-dim)',
    },
  },
} as const satisfies ClientFile
