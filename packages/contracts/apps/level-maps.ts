import { workflow } from './workflow'

export const levelMaps = workflow({
  id: 'level-maps',
  group: 'games',
  tools: ['repo-images', 'repo-calc', 'repo-json'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'browser', need: 'must' },
  ],
  task: 'Take a tile sheet and build an editable map with collisions, exits, spawn points and a playable route.',
  deliver: [
    'A map in Tiled JSON',
    'Separate art and collision layers',
    'A route preview with broken paths marked',
  ],
  verify:
    'Load the map in a clean project. Find unreachable exits, blocked starts and broken tile references.',
})
