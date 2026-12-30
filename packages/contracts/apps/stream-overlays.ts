import { workflow } from './workflow'

export const streamOverlays = workflow({
  id: 'stream-overlays',
  group: 'video',
  tools: ['repo-color', 'repo-svg', 'repo-html'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'browser', need: 'must' },
  ],
  task: 'Create a set of live scenes with a countdown, camera frame, lower thirds and break screen.',
  deliver: [
    'Transparent browser sources',
    'A camera frame and name straps',
    'A local preview with scene controls',
  ],
  verify: 'Test transparency, long handles and scene switches in a local preview without going live.',
})
