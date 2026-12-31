import type { Client, Route, View } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { callCommand, nativeName, sampleArgs, toolsCommand } from '../../lib/commands'
import { meta } from '../../lib/servers'
import type { Session } from './counts'

/** A tool and the line that takes its place. */
export type Swap = { name: string; command: string; about?: string }

/** The Bash command for a built-in tool, using what this machine and this agent have. */
export function commandFor(tool: string, a: View) {
  const rg = a.freehand?.commands?.includes('rg')
  switch (tool.toLowerCase()) {
    case 'read':
      return "sed -n '1,120p' README.md"
    case 'write':
      return "cat > notes.md <<'EOF' …"
    case 'edit':
      return "sed -i 's/old/new/' src/app.ts"
    case 'patch':
      return "git apply <<'EOF' …"
    case 'notebookedit':
      return "python - <<'EOF' …"
    case 'glob':
      return rg ? "rg --files -g '*.ts'" : "find . -name '*.ts'"
    case 'grep':
      return rg ? "rg -n 'TODO' src" : "grep -rn 'TODO' src"
    case 'powershell':
      return "powershell.exe -Command 'Get-Date'"
    case 'monitor':
      return 'until grep -q ready app.log; do sleep 2; done'
    case 'write_stdin':
      return "printf 'y\\n' | npm init"
    case 'webfetch':
      return 'curl -sL https://example.com'
    case 'enterworktree':
      return 'git worktree add ../fix && cd ../fix'
    case 'exitworktree':
      return 'git worktree remove ../fix'
    default:
      return [...a.policy.checks, ...a.policy.automatic][0]?.command ?? 'git status'
  }
}

type Tool = { name: string; about?: string; args: Record<string, unknown> }
/** The tools of a server, or nothing while they are not known. */
export function toolsIn(r: Route, t: Translator): Tool[] | undefined {
  const known = meta(r)
  // A built-in server has one tool, which is known without asking.
  if (known)
    return [{ name: known.tool, about: t(`toolAbout.${known.tool}`), args: { ...known.example } }]
  return r.tools?.map((x) => ({ name: x.name, about: x.description, args: sampleArgs(x) }))
}

/** What the agent does to find out what a server or a skill has to offer. */
export function lookUp(now: Session, what: { server: string } | { skill: string }) {
  if ('skill' in what && now.bash) return 'freehand skill ' + what.skill
  if ('server' in what && !now.looksUp) return toolsCommand(what.server)
  return 'find ' + JSON.stringify(what)
}
/** How it uses one tool of a server. `later` is one that it has looked up. */
export function useTool(now: Session, client: Client, r: Route, tool: Tool, later: boolean) {
  if (!later) return nativeName(client, r.name, tool.name)
  if (!now.looksUp) return callCommand(r.name, tool.name, tool.args)
  return 'call ' + JSON.stringify({ server: r.name, tool: tool.name, arguments: tool.args })
}
