import { workflow } from './workflow'

export const arPreview = workflow({
  id: 'ar-preview',
  group: 'models',
  tools: ['repo-units', 'repo-html'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'browser', need: 'must' },
    { id: 'blender', need: 'nice' },
  ],
  task: 'Place a properly scaled product in a real room using a mobile AR viewer and provide a normal 3D fallback.',
  deliver: [
    'An AR-ready product page',
    'A rotatable fallback view',
    'A device checklist and size reference',
  ],
  verify: 'Check size against a known object on a supported phone. Clearly label any untested platform.',
})
