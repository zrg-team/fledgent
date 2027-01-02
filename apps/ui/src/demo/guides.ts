import { clientFacts, clients, type Client, type GuideFile, type Guides } from '@fledgent/contracts'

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
  file('~/.claude/CLAUDE.md', 'usual', 'user', ['claude', 'opencode'], '{{demo.guideHome}}'),
  file('~/.codex/AGENTS.md', 'usual', 'user', ['codex'], '{{demo.guideHome}}'),
]
/** One project has a file for each client, one shares a file, and the others have none. */
const projects: Record<string, GuideFile[]> = {
  'demo-0': [
    file(
      'CLAUDE.md',
      'usual',
      'project',
      ['claude'],
      '# atlas-demo\n\n- {{demo.rulePnpm}}\n- {{demo.ruleScroll}}',
    ),
    file(
      'AGENTS.md',
      'usual',
      'project',
      ['codex', 'opencode'],
      '# atlas-demo\n\n- {{demo.rulePnpm}}\n- {{demo.ruleSchema}}',
    ),
  ],
  'demo-1': [
    file(
      'AGENTS.md',
      'usual',
      'project',
      clients.filter((c) => clientFacts[c].guide.names.includes('AGENTS.md')),
      '# payments-api\n\n- {{demo.ruleApiShape}}\n- {{demo.ruleIntegration}}',
    ),
  ],
}

/** The files with instructions in the sample projects. */
export function sampleCommon(id: string) {
  const sources = projects[id] ?? []
  if (sources.length < 2) return []
  return sources[0].text
    .split('\n')
    .filter((line) => line.startsWith('- ') && sources.every((f) => f.text.includes(line)))
    .map((s) => s.slice(2))
}

export function sampleGuides(id: string): Guides {
  const own = projects[id] ?? []
  return {
    files: [...own, ...home],
    without: clients.filter((c) => !own.some((f) => f.clients.includes(c))),
  }
}
