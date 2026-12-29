import type { Client } from './clients'

/**
 * Programs that the apps work with. Fledgent only looks for them: installing one changes the
 * whole computer, so the user does that with the shown command.
 */
export type Platform = 'windows' | 'mac' | 'linux'
export const programIds = ['node', 'python', 'uv', 'git', 'browser', 'ffmpeg', 'blender'] as const
export type ProgramId = (typeof programIds)[number]
export type Program = {
  title: string
  site: string
  /** What it is called in a terminal. The first one that works counts. */
  names: string[]
  /** Makes it say its version. Empty for a program that would open a window instead. */
  args: string[]
  /**
   * Where installers put it when they do not add it to PATH. engines/skills fills in `{home}`,
   * `{programs}`, `{programs32}` and `{local}`, and `*` stands for any part of a name.
   */
  places?: string[]
  /** The command that installs it. */
  get: Record<Platform, string>
}
export const programs: Record<ProgramId, Program> = {
  node: {
    title: 'Node.js',
    site: 'nodejs.org',
    names: ['node'],
    args: ['--version'],
    places: ['{programs}/nodejs/node.exe'],
    get: {
      windows: 'winget install --id OpenJS.NodeJS.LTS -e',
      mac: 'brew install node',
      linux: 'sudo apt install nodejs npm',
    },
  },
  python: {
    title: 'Python',
    site: 'python.org',
    names: ['python3', 'python'],
    args: ['--version'],
    places: ['{local}/Programs/Python/Python3*/python.exe'],
    get: {
      windows: 'winget install --id Python.Python.3.13 -e',
      mac: 'brew install python',
      linux: 'sudo apt install python3 python3-venv',
    },
  },
  uv: {
    title: 'uv',
    site: 'docs.astral.sh/uv',
    names: ['uv'],
    args: ['--version'],
    places: ['{home}/.local/bin/uv.exe'],
    get: {
      windows: 'winget install --id astral-sh.uv -e',
      mac: 'brew install uv',
      linux: 'pipx install uv',
    },
  },
  git: {
    title: 'Git',
    site: 'git-scm.com',
    names: ['git'],
    args: ['--version'],
    places: ['{programs}/Git/cmd/git.exe'],
    get: {
      windows: 'winget install --id Git.Git -e',
      mac: 'brew install git',
      linux: 'sudo apt install git',
    },
  },
  browser: {
    title: 'Chrome / Edge',
    site: 'google.com/chrome',
    names: ['google-chrome', 'google-chrome-stable', 'microsoft-edge', 'chromium', 'chrome', 'msedge'],
    args: [],
    places: [
      '{programs}/Google/Chrome/Application/chrome.exe',
      '{programs32}/Google/Chrome/Application/chrome.exe',
      '{local}/Google/Chrome/Application/chrome.exe',
      '{programs32}/Microsoft/Edge/Application/msedge.exe',
      '{programs}/Microsoft/Edge/Application/msedge.exe',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ],
    get: {
      windows: 'winget install --id Google.Chrome -e',
      mac: 'brew install --cask google-chrome',
      linux: 'sudo apt install chromium',
    },
  },
  ffmpeg: {
    title: 'FFmpeg',
    site: 'ffmpeg.org',
    names: ['ffmpeg'],
    args: ['-version'],
    places: ['{local}/Microsoft/WinGet/Links/ffmpeg.exe'],
    get: {
      windows: 'winget install --id Gyan.FFmpeg -e',
      mac: 'brew install ffmpeg',
      linux: 'sudo apt install ffmpeg',
    },
  },
  blender: {
    title: 'Blender',
    site: 'blender.org',
    names: ['blender'],
    args: ['--version'],
    places: [
      '{programs}/Blender Foundation/Blender */blender.exe',
      '/Applications/Blender.app/Contents/MacOS/Blender',
    ],
    get: {
      windows: 'winget install --id BlenderFoundation.Blender -e',
      mac: 'brew install --cask blender',
      linux: 'sudo snap install blender --classic',
    },
  },
}
/** Where a program is, and what it said about its version. */
export type FoundProgram = { path: string; version?: string; listed: boolean }
/** What an app can count on here. */
/** A folder for new projects. `projects`: how many projects of the user are in it already. */
export type Place = { path: string; projects: number }
export type Machine = {
  platform: Platform
  /** Where a new project folder can go. The first one is used unless the user chooses another. */
  places: Place[]
  /** The clients whose program was found. */
  clients: Record<Client, boolean>
  /** The one that a new project gets unless the user takes another. None is installed without it. */
  client?: Client
  /** Programs that download and start MCP servers: npx and uvx. */
  runners: string[]
  programs: Partial<Record<ProgramId, FoundProgram>>
}
