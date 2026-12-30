import { workflow } from './workflow'

export const photoScan = workflow({
  id: 'photo-scan',
  group: 'models',
  tools: ['repo-images', 'repo-units', 'repo-size'],
  programs: [
    { id: 'meshroom', need: 'must' },
    { id: 'blender', need: 'nice' },
  ],
  task: 'Reconstruct a textured object from overlapping photos and show where more coverage is needed.',
  deliver: [
    'A photo coverage report',
    'A textured mesh when reconstruction succeeds',
    'A list of missing views and scale checks',
  ],
  verify: 'Measure a known distance, inspect holes and flag estimated scale.',
})
