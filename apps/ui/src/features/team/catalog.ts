import type { TeamLook } from '@fledgent/contracts'
import type { Locale } from '@fledgent/i18n'
import { teamRoles as en, roleInstructions } from '@fledgent/i18n/locales/en/teamRoles'
import { teamRoles as vi } from '@fledgent/i18n/locales/vi/teamRoles'

export type Role = {
  role: string
  name: string
  title: string
  about: string
  group: string
  look: TeamLook
  shape: string
  skills: string[]
  always: string[]
  prompt: string
}

type Preset = Omit<Role, 'role' | 'skills' | 'title' | 'about' | 'always' | 'prompt'> & {
  role: keyof typeof en.roles
  skills: (keyof typeof en.lessons)[]
}
const presets: Preset[] = [
  {
    role: 'builder',
    name: 'Rivet',
    group: 'code',
    look: {
      hat: 'hardhat',
      outfit: 'vest',
      right: 'hammer',
      main: '#f2894b',
      detail: '#f5b83d',
      top: '#f5b83d',
    },
    shape: 'bear',
    skills: ['smallest-change'],
  },
  {
    role: 'reviewer',
    name: 'Lens',
    group: 'code',
    look: {
      hat: 'detective',
      glasses: 'monocle',
      outfit: 'trench',
      right: 'lens',
      main: '#9a6a45',
      detail: '#e6cfa1',
      top: '#9a6a45',
    },
    shape: 'owl',
    skills: ['review-by-weight', 'read-like-a-stranger'],
  },
  {
    role: 'tester',
    name: 'Fizz',
    group: 'code',
    look: {
      hat: 'curls',
      glasses: 'goggles',
      outfit: 'lab',
      right: 'flask',
      main: '#a56be0',
      detail: '#f2894b',
      top: '#a56be0',
    },
    shape: 'frog',
    skills: ['repeat-a-bug', 'try-like-a-person'],
  },
  {
    role: 'designer',
    name: 'Hue',
    group: 'picture',
    look: {
      hat: 'beret',
      outfit: 'stripes',
      neck: 'bowtie',
      right: 'brush',
      left: 'palette',
      main: '#e85d5d',
      detail: '#4b78d8',
      top: '#e85d5d',
    },
    shape: 'cat',
    skills: ['every-state', 'three-widths'],
  },
  {
    role: 'security',
    name: 'Bastion',
    group: 'code',
    look: {
      hat: 'knight',
      outfit: 'armor',
      right: 'sword',
      left: 'shield',
      main: '#4b78d8',
      detail: '#f5b83d',
      top: '#e85d5d',
    },
    shape: 'turtle',
    skills: ['think-like-a-thief'],
  },
  {
    role: 'release',
    name: 'Anchor',
    group: 'code',
    look: {
      hat: 'captain',
      outfit: 'officer',
      right: 'flag',
      main: '#33508c',
      detail: '#e85d5d',
      top: '#33508c',
    },
    shape: 'whale',
    skills: ['way-back'],
  },
  {
    role: 'writer',
    name: 'Quill',
    group: 'word',
    look: {
      glasses: 'round',
      outfit: 'turtleneck',
      neck: 'scarf',
      right: 'pencil',
      left: 'book',
      main: '#4fae6a',
      detail: '#e85d5d',
    },
    shape: 'penguin',
    skills: ['one-thought-each'],
  },
  {
    role: 'researcher',
    name: 'Atlas',
    group: 'word',
    look: {
      hat: 'graduate',
      glasses: 'reading',
      outfit: 'suit',
      right: 'book',
      main: '#4d5763',
      detail: '#f5b83d',
      top: '#4d5763',
    },
    shape: 'elephant',
    skills: ['name-the-source'],
  },
  {
    role: 'speed',
    name: 'Dash',
    group: 'code',
    look: {
      hat: 'bike',
      glasses: 'sun',
      outfit: 'jersey',
      neck: 'whistle',
      right: 'watch',
      main: '#b9d84e',
      detail: '#4d5763',
      top: '#b9d84e',
    },
    shape: 'bunny',
    skills: ['measure-five-times'],
  },
  {
    role: 'keeper',
    name: 'Wick',
    group: 'code',
    look: {
      hat: 'miner',
      outfit: 'overalls',
      right: 'wrench',
      left: 'lantern',
      main: '#4b78d8',
      detail: '#f5b83d',
      top: '#f5b83d',
    },
    shape: 'dog',
    skills: ['one-update-at-a-time'],
  },
  {
    role: 'data',
    name: 'Tally',
    group: 'code',
    look: {
      glasses: 'square',
      outfit: 'waistcoat',
      neck: 'bowtie',
      right: 'laptop',
      main: '#6658c9',
      detail: '#ee7fb0',
      top: '#6658c9',
      hat: 'bun',
    },
    shape: 'octopus',
    skills: ['show-the-query'],
  },
  {
    role: 'planner',
    name: 'Compass',
    group: 'word',
    look: {
      hat: 'fedora',
      outfit: 'suit',
      neck: 'tie',
      right: 'clipboard',
      main: '#4b78d8',
      detail: '#e85d5d',
      top: '#4b78d8',
    },
    shape: 'fox',
    skills: ['cut-into-days'],
  },
  {
    role: 'helper',
    name: 'Echo',
    group: 'word',
    look: {
      hat: 'headset',
      face: 'blush',
      outfit: 'hoodie',
      neck: 'badge',
      right: 'coffee',
      main: '#ee7fb0',
      detail: '#5bb7ee',
      top: '#ee7fb0',
    },
    shape: 'koala',
    skills: ['quote-people'],
  },
  {
    role: 'translator',
    name: 'Lingo',
    group: 'word',
    look: {
      hat: 'blossoms',
      outfit: 'kimono',
      right: 'envelope',
      main: '#2fa7a0',
      detail: '#f4f4ef',
      top: '#2fa7a0',
    },
    shape: 'duck',
    skills: ['check-the-longest'],
  },
  {
    role: 'director',
    name: 'Take',
    group: 'picture',
    look: {
      hat: 'cap',
      glasses: 'aviators',
      outfit: 'biker',
      right: 'megaphone',
      left: 'clapper',
      main: '#4d5763',
      detail: '#e85d5d',
      top: '#4d5763',
    },
    shape: 'lion',
    skills: ['film-in-one-sentence'],
  },
  {
    role: 'sound',
    name: 'Hum',
    group: 'picture',
    look: {
      hat: 'headphones',
      outfit: 'tee',
      right: 'guitar',
      main: '#a56be0',
      detail: '#b9d84e',
      top: '#a56be0',
    },
    shape: 'bat',
    skills: ['voices-first'],
  },
  {
    role: 'photographer',
    name: 'Iris',
    group: 'picture',
    look: {
      hat: 'bucket',
      outfit: 'plaid',
      right: 'camera',
      main: '#4fae6a',
      detail: '#e85d5d',
      top: '#e6cfa1',
    },
    shape: 'raccoon',
    skills: ['name-the-license'],
  },
  {
    role: 'modeller',
    name: 'Voxel',
    group: 'picture',
    look: {
      hat: 'propeller',
      glasses: 'vr',
      outfit: 'sweater',
      right: 'cube',
      main: '#5bb7ee',
      detail: '#f2894b',
      top: '#5bb7ee',
    },
    shape: 'hedgehog',
    skills: ['ready-to-print'],
  },
  {
    role: 'marketer',
    name: 'Spark',
    group: 'word',
    look: {
      hat: 'party',
      outfit: 'hero',
      back: 'cape',
      right: 'trophy',
      main: '#e85d5d',
      detail: '#4b78d8',
      top: '#5bb7ee',
    },
    shape: 'star',
    skills: ['one-message'],
  },
  {
    role: 'numbers',
    name: 'Penny',
    group: 'word',
    look: {
      hat: 'tophat',
      glasses: 'monocle',
      face: 'moustache',
      outfit: 'tux',
      right: 'key',
      main: '#4d5763',
      detail: '#e6cfa1',
      top: '#4d5763',
    },
    shape: 'pig',
    skills: ['cost-each-month'],
  },
  {
    role: 'teacher',
    name: 'Sage',
    group: 'word',
    look: {
      hat: 'wizard',
      face: 'white',
      outfit: 'toga',
      right: 'wand',
      main: '#6658c9',
      detail: '#f5b83d',
      top: '#6658c9',
    },
    shape: 'dragon',
    skills: ['example-first'],
  },
  {
    role: 'gardener',
    name: 'Moss',
    group: 'code',
    look: {
      hat: 'straw',
      outfit: 'apron',
      right: 'broom',
      left: 'plant',
      main: '#4fae6a',
      detail: '#e6cfa1',
      top: '#e85d5d',
    },
    shape: 'mouse',
    skills: ['prove-it-is-unused'],
  },
  {
    role: 'medic',
    name: 'Pulse',
    group: 'code',
    look: {
      hat: 'medic',
      face: 'medical',
      outfit: 'scrubs',
      neck: 'stethoscope',
      right: 'phone',
      main: '#2fa7a0',
      detail: '#f4f4ef',
    },
    shape: 'axolotl',
    skills: ['stop-the-damage'],
  },
  {
    role: 'explorer',
    name: 'Drift',
    group: 'code',
    look: { hat: 'space', outfit: 'space', back: 'jetpack', main: '#f2894b', detail: '#5bb7ee' },
    shape: 'alien',
    skills: ['try-in-a-copy'],
  },
]

const groups: [keyof typeof en.sets, Preset['role'][]][] = [
  ['app', ['builder', 'reviewer', 'tester']],
  ['website', ['designer', 'builder', 'writer', 'tester', 'release']],
  ['openSource', ['builder', 'reviewer', 'helper', 'writer', 'release']],
  ['film', ['director', 'photographer', 'sound', 'writer']],
  ['printing', ['modeller', 'tester', 'planner']],
  ['research', ['researcher', 'data', 'writer', 'teacher']],
]

function catalog(labels: typeof en) {
  const roles: Role[] = presets.map((preset) => ({
    ...preset,
    ...labels.roles[preset.role],
    ...roleInstructions[preset.role],
  }))
  const sets: [string, string, string[]][] = groups.map(([key, ids]) => [
    labels.sets[key].name,
    labels.sets[key].about,
    ids,
  ])
  const lessons: Record<string, string> = labels.lessons
  return { roles, sets, lessons }
}

const english = catalog(en)
const vietnamese = catalog(vi)

export const { roles, sets, lessons } = english
export function catalogFor(locale: Locale) {
  return locale === 'vi' ? vietnamese : english
}
