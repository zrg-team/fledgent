import { presetAbout } from '@fledgent/i18n/locales/en/presetAbout'
import type { ToolGroup } from './builtins'
import type { LocalSpec } from './extras'

export type PresetId = keyof typeof presetAbout

/**
 * MCP servers from other projects that a user can add with one click. Rules for this list:
 * no key or account is needed, the server keeps nothing in memory between two calls (each call
 * starts it again), and the version is fixed, so what was reviewed is what runs.
 * Checked on 28 December 2026: the hosted servers answered, and Semble, Code Review Graph,
 * MarkItDown and Basic Memory ran through Freehand. CodeGraph, Codebase Memory and Obsidian
 * follow their documentation and were not started.
 * Descriptions live in packages/i18n under the presetAbout namespace.
 */
export type Preset = {
  /** Also the name the agent calls it by. */
  id: PresetId
  title: string
  by: string
  group: ToolGroup
  site: string
  /** It changes more than its own index, such as notes. */
  writes?: true
} & (
  | { url: string }
  | {
      license: string
      command: 'npx' | 'uvx'
      /** The package name without a version, to recognize it in other configurations. */
      pkg: string
      args: string[]
      /** Fixed variables for the server, such as a switch for its usage statistics. */
      env?: Record<string, string>
      /** The user chooses a folder, which becomes the last argument. */
      folder?: boolean
      /** Where it keeps its index or data. */
      keeps?: string
      /** To run once in the project before the first call. */
      setup?: string
      /** The first call an agent should make. {root} is the project folder. */
      first?: { tool: string; args: Record<string, unknown> }
    }
)

export const presets: Preset[] = [
  {
    id: 'semble',
    title: 'Semble',
    by: 'MinishLab',
    group: 'tokens',
    site: 'github.com/MinishLab/semble',
    license: 'MIT',
    command: 'uvx',
    pkg: 'semble',
    args: ['--from', 'semble[mcp]==0.9.2', 'semble'],
    env: { HF_HUB_DISABLE_TELEMETRY: '1' },
    keeps: '~/.cache/semble',
    first: { tool: 'search', args: { query: 'login', repo: '.' } },
  },
  {
    id: 'codegraph',
    title: 'CodeGraph',
    by: 'colbymchenry',
    group: 'graph',
    site: 'github.com/colbymchenry/codegraph',
    license: 'MIT',
    command: 'npx',
    pkg: '@colbymchenry/codegraph',
    args: ['-y', '@colbymchenry/codegraph@1.6.7', 'serve', '--mcp', '--no-telemetry'],
    keeps: '.codegraph/',
    setup: 'npx -y @colbymchenry/codegraph@1.6.7 init',
    first: { tool: 'codegraph_explore', args: { query: 'How does login work?' } },
  },
  {
    id: 'code-review-graph',
    title: 'Code Review Graph',
    by: 'tirth8205',
    group: 'graph',
    site: 'github.com/tirth8205/code-review-graph',
    license: 'MIT',
    command: 'uvx',
    pkg: 'code-review-graph',
    args: ['code-review-graph==2.4.0.1', 'serve'],
    keeps: '.code-review-graph/',
    first: { tool: 'build_or_update_graph_tool', args: {} },
  },
  {
    id: 'codebase-memory',
    title: 'Codebase Memory',
    by: 'DeusData',
    group: 'graph',
    site: 'github.com/DeusData/codebase-memory-mcp',
    license: 'MIT',
    command: 'npx',
    pkg: 'codebase-memory-mcp',
    args: ['-y', 'codebase-memory-mcp@0.13.0'],
    keeps: '~/.cache/codebase-memory-mcp',
    first: { tool: 'index_repository', args: { repo_path: '{root}' } },
  },
  {
    id: 'context7',
    title: 'Context7',
    by: 'Upstash',
    group: 'knowledge',
    site: 'github.com/upstash/context7',
    url: 'https://mcp.context7.com/mcp',
  },
  {
    id: 'deepwiki',
    title: 'DeepWiki',
    by: 'Cognition',
    group: 'knowledge',
    site: 'docs.devin.ai/work-with-devin/deepwiki-mcp',
    url: 'https://mcp.deepwiki.com/mcp',
  },
  {
    id: 'gitmcp',
    title: 'GitMCP',
    by: 'GitMCP',
    group: 'knowledge',
    site: 'gitmcp.io',
    url: 'https://gitmcp.io/docs',
  },
  {
    id: 'basic-memory',
    title: 'Basic Memory',
    by: 'Basic Machines',
    group: 'knowledge',
    site: 'github.com/basicmachines-co/basic-memory',
    writes: true,
    license: 'AGPL-3.0',
    command: 'uvx',
    pkg: 'basic-memory',
    args: ['basic-memory==1.1.0', 'mcp'],
    env: { BASIC_MEMORY_NO_PROMOS: '1' },
    keeps: '~/basic-memory',
  },
  {
    id: 'obsidian',
    title: 'Obsidian',
    by: 'bitbonsai (MCPVault)',
    group: 'knowledge',
    site: 'github.com/bitbonsai/mcpvault',
    writes: true,
    license: 'MIT',
    command: 'npx',
    pkg: '@bitbonsai/mcpvault',
    args: ['-y', '@bitbonsai/mcpvault@0.20.0'],
    folder: true,
  },
  {
    id: 'markitdown',
    title: 'MarkItDown',
    by: 'Microsoft',
    group: 'knowledge',
    site: 'github.com/microsoft/markitdown',
    license: 'MIT',
    command: 'uvx',
    pkg: 'markitdown-mcp',
    args: ['markitdown-mcp==0.0.1a9'],
  },
  {
    id: 'exa',
    title: 'Exa',
    by: 'Exa',
    group: 'knowledge',
    site: 'exa.ai/docs',
    url: 'https://mcp.exa.ai/mcp',
  },
  {
    id: 'grep-app',
    title: 'grep.app',
    by: 'Vercel',
    group: 'code',
    site: 'grep.app',
    url: 'https://mcp.grep.app',
  },
  {
    id: 'microsoft-learn',
    title: 'Microsoft Learn',
    by: 'Microsoft',
    group: 'knowledge',
    site: 'learn.microsoft.com/training/support/mcp',
    url: 'https://learn.microsoft.com/api/mcp',
  },
  {
    id: 'aws-knowledge',
    title: 'AWS Knowledge',
    by: 'Amazon Web Services',
    group: 'knowledge',
    site: 'awslabs.github.io/mcp',
    url: 'https://knowledge-mcp.global.api.aws',
  },
  {
    id: 'cloudflare-docs',
    title: 'Cloudflare Docs',
    by: 'Cloudflare',
    group: 'knowledge',
    site: 'developers.cloudflare.com',
    url: 'https://docs.mcp.cloudflare.com/mcp',
  },
  {
    id: 'openai-docs',
    title: 'OpenAI Docs',
    by: 'OpenAI',
    group: 'knowledge',
    site: 'developers.openai.com',
    url: 'https://developers.openai.com/mcp',
  },
  {
    id: 'claude-code-docs',
    title: 'Claude Code Docs',
    by: 'Anthropic',
    group: 'knowledge',
    site: 'code.claude.com/docs',
    url: 'https://code.claude.com/docs/mcp',
  },
  {
    id: 'hugging-face',
    title: 'Hugging Face',
    by: 'Hugging Face',
    group: 'knowledge',
    site: 'huggingface.co/docs/hub/agents-mcp',
    url: 'https://huggingface.co/mcp',
  },
  {
    id: 'langchain-docs',
    title: 'LangChain Docs',
    by: 'LangChain',
    group: 'knowledge',
    site: 'docs.langchain.com',
    url: 'https://docs.langchain.com/mcp',
  },
  {
    id: 'svelte',
    title: 'Svelte',
    by: 'Svelte',
    group: 'knowledge',
    site: 'svelte.dev/docs/ai',
    url: 'https://mcp.svelte.dev/mcp',
  },
  {
    id: 'astro-docs',
    title: 'Astro Docs',
    by: 'Astro',
    group: 'knowledge',
    site: 'docs.astro.build',
    url: 'https://mcp.docs.astro.build/mcp',
  },
]

/** The configuration that is saved when a user adds a server from the list. */
export function presetSpec(p: Preset, folder = ''): LocalSpec {
  const base = { name: p.id, description: '' }
  if ('url' in p) return { ...base, transport: 'http', url: p.url }
  const args = p.folder ? [...p.args, folder] : p.args
  return { ...base, transport: 'stdio', command: p.command, args, env: [] }
}

const isPackage = (word: unknown, pkg: string) =>
  typeof word === 'string' &&
  word.startsWith(pkg) &&
  /^(\[[\w,-]+\])?($|@|==)/.test(word.slice(pkg.length))

/** Recognizes a listed server in any client's configuration, whatever its version. */
export function presetOf(spec: { url?: unknown; command?: unknown; args?: unknown }) {
  if (spec.url) return presets.find((p) => 'url' in p && p.url === spec.url)
  const words = [spec.command, spec.args].flat()
  return presets.find((p) => 'pkg' in p && words.some((x) => isPackage(x, p.pkg)))
}
