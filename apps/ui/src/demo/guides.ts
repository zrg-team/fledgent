import type { Client, GuideFile, Guides } from '@fledgent/contracts'

const file = (
  label: string,
  kind: GuideFile['kind'],
  scope: GuideFile['scope'],
  readers: Client[],
  text: string,
): GuideFile => ({
  path: label,
  label,
  kind,
  scope,
  clients: readers,
  size: 60 + text.length * 14,
  text,
})

const home = [
  // OpenCode takes this one while it has no file of its own for all projects.
  file('~/.claude/CLAUDE.md', 'claude', 'user', ['claude', 'opencode'], '{{demo.guideHome}}'),
  file('~/.codex/AGENTS.md', 'agents', 'user', ['codex'], '{{demo.guideHome}}'),
]
/** One project has a file for each client, one shares a file, and the others have none. */
const projects: Record<string, GuideFile[]> = {
  'demo-0': [
    file(
      'CLAUDE.md',
      'claude',
      'project',
      ['claude'],
      '# atlas-demo\n\n- {{demo.rulePnpm}}\n- {{demo.ruleScroll}}',
    ),
    file(
      'AGENTS.md',
      'agents',
      'project',
      ['codex', 'opencode'],
      '# atlas-demo\n\n- {{demo.rulePnpm}}\n- {{demo.ruleSchema}}',
    ),
  ],
  'demo-1': [
    file(
      'AGENTS.md',
      'agents',
      'project',
      ['claude', 'codex', 'opencode'],
      '# payments-api\n\n- {{demo.ruleApiShape}}\n- {{demo.ruleIntegration}}',
    ),
  ],
}

/** The files with instructions in the sample projects. */
export function sampleGuides(id: string): Guides {
  const own = projects[id] ?? []
  return {
    files: [...own, ...home],
    without: own.length ? [] : ['claude', 'codex', 'opencode'],
  }
}
