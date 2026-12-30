import { workflow } from './workflow'

export const adaptiveMusic = workflow({
  id: 'adaptive-music',
  group: 'sound',
  tools: ['repo-calc'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'browser', need: 'must' },
    { id: 'ffmpeg', need: 'nice' },
  ],
  task: 'Turn loops and stems into an interactive score that switches between exploration, danger and recovery on cue.',
  deliver: [
    'A state and transition table',
    'Looping stems and timing cues',
    'A playable music switcher',
  ],
  verify:
    'Trigger every transition near and between beats. Check repeated triggers, silence and clipping.',
})
