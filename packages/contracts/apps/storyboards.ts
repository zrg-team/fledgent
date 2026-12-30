import { workflow } from './workflow'

export const storyboards = workflow({
  id: 'storyboards',
  group: 'video',
  tools: ['repo-images', 'repo-color'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'browser', need: 'must' },
    { id: 'ffmpeg', need: 'nice' },
  ],
  task: 'Turn a script into numbered panels with camera directions, timing and a rough playback before final animation.',
  deliver: ['Numbered shot panels', 'A timed rough cut', 'An editable shot list with dialogue'],
  verify: 'Change one shot length, recalculate later timecodes and confirm dialogue still fits.',
})
