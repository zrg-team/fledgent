import type { ViewRow } from '../terminal'

/**
 * The MCP server that carries the one Bash tool into every client. All of them show it in front
 * of the tool, so it is short: `mcp__fledgent__Bash`, `fledgent_bash`.
 */
export const freehandServer = 'fledgent'

/** Work that a Bash command does just as well, so the client's own tool is removed. */
export type ReplacedTask = 'files' | 'find' | 'commands' | 'web' | 'worktrees'
/** Work that stays with the client, because Bash cannot do it or the client cannot let go of it. */
export type KeptTask =
  | 'read'
  | 'websearch'
  | 'agents'
  | 'ask'
  | 'plan'
  | 'schedule'
  | 'findings'
  | 'loader'
  | 'extras'
  | 'image'
  | 'patch'
  | 'helpers'
  | 'skills'
type Tools<T> = readonly { task: T; names: readonly string[] }[]
/** What a session goes without: tools by their names, or by options, or by a part of its settings. */
export type Without = {
  names?: readonly string[]
  /** The option of the client that takes these names. */
  flag?: string
  args?: readonly string[]
  config?: Record<string, unknown>
}

/** How Freehand works in a client, checked with the version that its file names. */
export type FreehandFacts = {
  /**
   * What the one tool is called there, as in engines/freehand. A name that the client uses for a
   * tool with other arguments would make a model call it in the wrong way.
   */
  bash: string
  /** The client's own tools, by the work they do. */
  replaced: Tools<ReplacedTask>
  kept: Tools<KeptTask>
  /** Its tool that reads skills. A session that gets nothing from its settings goes without it. */
  skill?: string
  /**
   * What the engine passes for one session. `tools` removes the replaced ones. `strict` keeps
   * everything out that the client would load itself: MCP servers, plugins and skills. That is for
   * members of a team, and for projects from before these were two features. A browser of the client
   * itself stays in both, see `is_browser` in `engines/app/src/clients/mod.rs`.
   */
  off: { tools: Without; strict: Without }
}

/** The files with instructions that it looks for in a project. */
export type GuideFacts = {
  /** How the interactive client receives the extra instructions for a session. */
  delivery?: 'developer' | 'append' | 'file'
  /** The first one that it finds counts. */
  names: readonly string[]
  /** It also looks in the folders above the Git repo. */
  around?: true
}

/** What it remembers by itself, and what Fledgent can do about it. */
export type MemoryFacts = {
  /** The page that explains it. */
  page?: string
  /** It writes something down without being asked. */
  writes?: true
  /** The user turns that on with this command, in the client. */
  command?: string
  /** Fledgent can turn it on and off. */
  switches?: true
  /** Its sessions start with a list of notes, and find a note only through that or another note. */
  list?: true
  /** What somebody adds or corrects waits as a note until it works that in. */
  later?: true
  /** One session can get another folder for its notes, so it keeps those of a team member by itself. */
  folder?: true
}

/** The same thing on Windows, and on macOS and Linux. */
type Both = { windows: string; unix: string }
/**
 * How somebody who does not have it gets it from its maker, and signs in. Fledgent shows these commands
 * and then runs exactly them, so they are the ones of the documentation of the client.
 */
export type GetFacts = {
  /** Where its maker presents it, for people who want to know what it is. */
  page: string
  /**
   * The paths of its real logo. All logos here are from @lobehub/icons-static-svg, and
   * `features/setup/next.ts` of the page has the license.
   */
  mark: readonly string[]
  /** It is chosen until somebody takes another one. Only one client has this. */
  first?: true
  /** What its maker says about installing it. */
  site: string
  /** Bash runs it, and PowerShell on Windows unless `bash` says something else. */
  install: Both
  /** The command for Windows needs Bash, too. */
  bash?: true
  /** Settings of the installer itself, so that it ends without a question about something else. */
  quiet?: Readonly<Record<string, string>>
  /** Where that puts its program. `{home}` and `{local}` are the folders of the user. */
  folder: Both
  /**
   * The accounts it works with, by the names that people know. One without a name stands for all others.
   * `login` is what its program is given to sign in. A text `get_<id>` of the client says which plans
   * include it. `marks` are the paths of its logo, or of a few well-known ones.
   */
  services: readonly {
    id: string
    name?: string
    marks: readonly (readonly string[])[]
    login: readonly string[]
  }[]
  /**
   * Makes its program say whether somebody is signed in. Its exit code is the answer, unless it prints
   * `nobody`. Only yes or no is passed on, never what else it says about the account.
   */
  check: { args: readonly string[]; nobody?: string }
}

export type StepRow = Extract<ViewRow, { kind: 'step' }>
/** What a conversation looks like in its terminal, so that Fledgent can show one the same way. */
export type Look = {
  /** Some terminals preserve only this label when the client prints an image link. */
  imageLabel?: string
  /** In front of a request, a text, a step and its result. */
  signs: { ask: string; say: string; step: string; result: string }
  /**
   * The first line of a step: another sign, the name of the tool, and what it was given. `given` is
   * that in the words of Fledgent.
   */
  head(step: StepRow, given: string): { sign?: string; name: string; given?: string }
  /** What a tool was given stands in brackets. */
  brackets?: true
  /** Steps in a row that only look something up are one line. */
  sums?: true
  /** A command that still runs has a line about it, and a result that failed starts with a word. */
  tells?: true
  /** Ctrl+O opens everything, and the closed lines say so. */
  opens?: true
  /** A request and the field for the next one stand on a colored ground of their own. */
  box?: true
  /** Values for the variables in styles/talk.css that are different here. */
  style?: Record<`--tk-${string}`, string>
}

/**
 * What Fledgent has to know about a client, apart from how the programs in `engines` work with it.
 * Everything that is left out is something that the client cannot do, or does like most others.
 */
export type ClientFile = {
  /** Suggestions for a new session. Some clients also cache a model list locally. */
  run?: {
    cached?: true
    /** With an explicit model the client must finish resuming before it takes input. */
    promptAfterResume?: true
    models: readonly string[]
    efforts: readonly string[]
    /** This client needs a provider/model ID to set a reasoning variant. */
    provider?: boolean
  }
  /** Its name in requests and in saved files, so it never changes. */
  id: string
  /** The name of the product, the same in every language. */
  name: string
  /** One line that is drawn on 24 × 24 units. */
  logo: string
  /** Its color in every chart. Told apart from the others also by people who see fewer colors. */
  color: { dark: string; light: string }
  /** Where its profile is in a project. `{name}` is the one of the project. */
  profile: string
  /** What it is called in a terminal, and what comes before the ID of a session to go on with it. */
  program: string
  resume: string
  /** Who has a server that this client saves in its own settings: this project, its folder, or all. */
  keepsServersFor?: 'project' | 'folder' | 'all'
  /** What a terminal on Windows sends for a picture in the clipboard. Usually it is Ctrl+V. */
  picture?: string
  /** What it calls the tool of an MCP server. */
  toolName?(server: string, tool: string): string
  /**
   * It only names its skills when there are many, and reads one when it needs it. So Fledgent leaves them to
   * it, and nothing would get smaller otherwise.
   */
  readsSkills?: true
  /** Fledgent can compress its sessions. */
  packs?: true
  guide?: GuideFacts
  memory?: MemoryFacts
  freehand?: FreehandFacts
  look?: Look
}
/** The same with an answer to everything. */
export type ClientFacts = Required<Omit<ClientFile, Open>> & Pick<ClientFile, Open>
type Open = 'run' | 'picture' | 'packs' | 'readsSkills' | 'keepsServersFor'
