import type { Route, View } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { callCommand, sampleArgs } from '../../lib/commands'
import { meta } from '../../lib/servers'

/** A tool and the Bash command that takes its place. */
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
    case 'skill': {
      // Skills learned from sessions are part of the instructions, so only documents are opened.
      const skill = a.policy.skills?.find((s) => s.origin === 'resource')
      return skill ? 'freehand skill ' + skill.name : 'freehand skills'
    }
    case 'enterworktree':
      return 'git worktree add ../fix && cd ../fix'
    case 'exitworktree':
      return 'git worktree remove ../fix'
    default:
      return [...a.policy.checks, ...a.policy.automatic][0]?.command ?? 'git status'
  }
}

/** The tools of a server, or nothing while they are not known. */
export function serverSwaps(r: Route, t: Translator): Swap[] | undefined {
  const known = meta(r)
  // A built-in server has one tool, which is known without asking.
  if (known)
    return [
      {
        name: known.tool,
        about: t(`toolAbout.${known.tool}`),
        command: callCommand(r.name, known.tool, known.example),
      },
    ]
  return r.tools?.map((x) => ({
    name: x.name,
    about: x.description,
    command: callCommand(r.name, x.name, sampleArgs(x)),
  }))
}
