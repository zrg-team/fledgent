import type { Client } from './clients'

/**
 * Programs that the apps work with. Fledgent only looks for them: installing one changes the
 * whole computer, so the user does that with the shown command. Only a client can be installed
 * here, because nothing works without one, see `get` in clients/types.ts.
 */
export type Platform = 'windows' | 'mac' | 'linux'
export const programIds = [
  'node',
  'python',
  'uv',
  'git',
  'browser',
  'ffmpeg',
  'blender',
  'godot',
  'meshroom',
  'tesseract',
  'pandoc',
  'inkscape',
  'cargo',
  'ollama',
] as const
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
  get: Partial<Record<Platform, string>>
}
export const programs: Record<ProgramId, Program> = {
  // Some tools are distributed as archives. Link to the vendor when no package command is known.
  godot: {
    title: 'Godot 4',
    site: 'godotengine.org/download',
    names: ['godot4', 'godot'],
    args: ['--version'],
    places: [
      '{local}/Microsoft/WinGet/Packages/GodotEngine.Godot_*/Godot_v4*_win64.exe',
      '/Applications/Godot.app/Contents/MacOS/Godot',
    ],
    get: { windows: 'winget install --id GodotEngine.Godot -e', mac: 'brew install --cask godot' },
  },
  meshroom: {
    title: 'Meshroom',
    site: 'alicevision.org',
    names: ['meshroom_batch', 'Meshroom'],
    args: [],
    get: {},
  },
  tesseract: {
    title: 'Tesseract OCR',
    site: 'tesseract-ocr.github.io',
    names: ['tesseract'],
    args: ['--version'],
    places: ['{programs}/Tesseract-OCR/tesseract.exe'],
    get: { mac: 'brew install tesseract', linux: 'sudo apt install tesseract-ocr' },
  },
  pandoc: {
    title: 'Pandoc',
    site: 'pandoc.org/installing.html',
    names: ['pandoc'],
    args: ['--version'],
    places: ['{local}/Pandoc/pandoc.exe', '{programs}/Pandoc/pandoc.exe'],
    get: {
      windows: 'winget install --id JohnMacFarlane.Pandoc -e',
      mac: 'brew install pandoc',
      linux: 'sudo apt install pandoc',
    },
  },
  inkscape: {
    title: 'Inkscape',
    site: 'inkscape.org',
    names: ['inkscape'],
    args: ['--version'],
    places: [
      '{programs}/Inkscape/bin/inkscape.exe',
      '/Applications/Inkscape.app/Contents/MacOS/inkscape',
    ],
    get: {
      windows: 'winget install --id Inkscape.Inkscape -e',
      mac: 'brew install --cask inkscape',
      linux: 'sudo apt install inkscape',
    },
  },
  cargo: {
    title: 'Rust / Cargo',
    site: 'rustup.rs',
    names: ['cargo'],
    args: ['--version'],
    places: ['{home}/.cargo/bin/cargo.exe', '{home}/.cargo/bin/cargo'],
    get: { windows: 'winget install --id Rustlang.Rustup -e' },
  },
  ollama: {
    title: 'Ollama',
    site: 'ollama.com/download',
    names: ['ollama'],
    args: ['--version'],
    places: ['{local}/Programs/Ollama/ollama.exe'],
    get: { windows: 'winget install --id Ollama.Ollama -e', mac: 'brew install ollama' },
  },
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
