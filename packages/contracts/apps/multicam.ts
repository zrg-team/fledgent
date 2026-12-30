import { workflow } from './workflow'

export const multicam = workflow({
  id: 'multicam',
  group: 'video',
  tools: ['repo-calc', 'repo-images', 'repo-time'],
  programs: [
    { id: 'ffmpeg', need: 'must' },
    { id: 'python', need: 'nice' },
  ],
  task: 'Align two or more recordings with separate microphone tracks and generate a cut timeline the editor can reopen.',
  deliver: ['Aligned source clips', 'A switch list or OTIO timeline', 'A low-resolution review cut'],
  verify: 'Check offset at the beginning, middle and end. Report drift before applying edits.',
})
