import { workflow } from './workflow'

export const gameLocalization = workflow({
  id: 'game-localization',
  group: 'games',
  tools: ['repo-csv', 'repo-images', 'repo-i18n', 'repo-json'],
  programs: [{ id: 'python', need: 'must' }],
  task: 'Compare game strings across languages. Flag missing keys, broken variables and labels that may overflow.',
  deliver: [
    'Issues keyed by string ID',
    'A glossary and suggested edits',
    'Screens to check in the game',
  ],
  verify:
    'Test {player}, two repeated variables and Vietnamese diacritics. Confirm overflow only in a rendered view.',
})
