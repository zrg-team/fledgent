import { workflow } from './workflow'

export const terrain = workflow({
  id: 'terrain',
  group: 'models',
  tools: ['repo-units', 'repo-calc', 'repo-geo'],
  programs: [
    { id: 'uv', need: 'must' },
    { id: 'blender', need: 'nice' },
  ],
  task: 'Build a heightmap, terrain mesh and contour preview from elevation data. City models currently assumes flat ground.',
  deliver: ['A heightmap', 'A terrain mesh and contour preview', 'Coordinates, scale and missing data'],
  verify: 'Match the coordinate system, sample elevations and tile edges. Flag missing data.',
})
