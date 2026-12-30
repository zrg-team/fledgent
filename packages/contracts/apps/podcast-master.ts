import { workflow } from './workflow'

export const podcastMaster = workflow({
  id: 'podcast-master',
  group: 'sound',
  tools: ['repo-calc'],
  programs: [
    { id: 'ffmpeg', need: 'must' },
    { id: 'python', need: 'nice' },
  ],
  task: 'Mix separate speakers, room tone, stings and music into an episode with a measured loudness report.',
  deliver: ['An episode master', 'A listening copy', 'A loudness and peak report'],
  verify:
    'Measure peaks and loudness, preserve speech dynamics and give the editor a list of spots to hear.',
})
