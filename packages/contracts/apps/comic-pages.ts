import { workflow } from './workflow'

export const comicPages = workflow({
  id: 'comic-pages',
  group: 'design',
  tools: ['repo-images', 'repo-svg', 'repo-color', 'repo-design'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'browser', need: 'must' },
  ],
  task: 'Lay out supplied art and scripts in panels with editable balloons, reading order and both page and vertical editions.',
  deliver: ['Editable panel layouts', 'A print proof', 'A phone reading strip'],
  verify: 'Check the order of dialogue and test how the balloons read at actual phone size.',
})
