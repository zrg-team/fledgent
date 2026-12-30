import { workflow } from './workflow'

export const practiceTracks = workflow({
  id: 'practice-tracks',
  group: 'sound',
  tools: ['repo-calc'],
  programs: [
    { id: 'ffmpeg', need: 'must' },
    { id: 'uv', need: 'nice' },
  ],
  task: 'Separate an authorized recording into estimated stems, then generate slowed loops and a backing track for rehearsal.',
  deliver: ['Practice loops at several speeds', 'A backing mix', 'An alignment and artifact checklist'],
  verify:
    'Check that tracks stay aligned, label separation artifacts and compare with the original mix.',
})
