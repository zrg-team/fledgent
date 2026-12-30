import { workflow } from './workflow'

export const godotProject = workflow({
  id: 'godot-project',
  group: 'games',
  tools: ['repo-images', 'repo-color', 'repo-calc', 'repo-files'],
  programs: [
    { id: 'godot', need: 'must' },
    { id: 'git', need: 'nice' },
  ],
  task: 'Build an editable native Godot scene with input actions and a playable loop. Include a target-specific export plan.',
  deliver: [
    'A project.godot file and scenes',
    'Input actions and GDScript source',
    'A playtest checklist and export notes',
  ],
  verify: 'Open the project, play two rounds, then launch an exported build before calling it ready.',
})
