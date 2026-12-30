// Clients of one project that do not know the same, for the tests of what is done about it.
import fs from 'node:fs'
import path from 'node:path'

export const clients = ['claude', 'codex', 'opencode']
/** It is never started. Only its version is asked for. */
export const client = `console.log(process.argv[2] === '--version' ? 'v2.6.7' : '')`

export const rules = `# Shop

- Run the tests before every commit
- Write short sentences in documents
- Use npm

## Release

Before a release:

- Ask the owner first
`
export const skill = (name, text) => `---\nname: ${name}\ndescription: How to ${name}.\n---\n${text}\n`
export const key = 'sk-made-up-0123456789abcdef'
/** One mismatch of each kind. */
export function drift(h) {
  h.put('shop/pnpm-lock.yaml', '')
  h.put('shop/CLAUDE.md', rules)
  const other = rules.replace('Use npm', 'Use pnpm').replace('short sentences', 'short simple sentences')
  h.put('shop/AGENTS.md', other + '- Tag the version\n')
  h.put('shop/.claude/skills/deploy/SKILL.md', skill('deploy', 'Push, then wait.'))
  h.put('shop/.agents/skills/deploy/SKILL.md', skill('deploy', 'Push.'))
  h.put('shop/.claude/skills/invoice/SKILL.md', skill('invoice', 'Add the tax.'))
  h.put('shop/.agents/skills/broken/SKILL.md', 'No head at all\n')
  const args = ['-y', 'notes@1.0.0']
  const servers = { notes: { command: 'npx', args, env: { NOTES_KEY: key } } }
  h.put('claude/.claude.json', JSON.stringify({ mcpServers: servers }))
  h.put('shop/.mcp.json', JSON.stringify({ mcpServers: { theirs: { command: 'node', args: ['x.js'] } } }))
}
/** Every file below these folders, with its text. */
export const everything = (h, ...folders) =>
  Object.fromEntries(
    folders.flatMap((name) => {
      const top = path.join(h.base, name)
      const all = fs.readdirSync(top, { recursive: true, withFileTypes: true })
      const files = all.filter((x) => x.isFile()).map((x) => path.join(x.parentPath, x.name))
      return files.map((file) => [path.relative(h.base, file), fs.readFileSync(file, 'latin1')])
    }),
  )
