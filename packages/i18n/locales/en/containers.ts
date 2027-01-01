export const containers = {
  title: 'Containers',
  count: { one: '{count} container', other: '{count} containers' },
  running: { one: '{count} running', other: '{count} running' },
  stopped: { one: '{count} stopped', other: '{count} stopped' },
  body: 'They belong to this project. Open one to see why, and what it writes.',
  single: 'Started one by one',

  state_created: 'Never started',
  state_running: 'Running',
  state_paused: 'Paused',
  state_restarting: 'Restarting',
  state_removing: 'Being deleted',
  state_exited: 'Stopped',
  state_dead: 'Broken',
  health_starting: 'Getting ready',
  health_unhealthy: 'Not healthy',
  failed: 'Ended with error {code}',

  why: 'Why it is listed',
  why_compose: 'Compose has started it from a file in this project.',
  why_dev: 'It is the dev container in which an editor opens this project.',
  why_supabase: 'Supabase has started it for this project.',
  why_mount: 'It uses a folder or a file of this project.',
  why_session: 'An agent has started it from this project, {time}.',

  name: 'Name',
  image: 'Image',
  stack: 'Compose project',
  ports: 'Addresses',
  created: 'Created',
  code: 'Exit code',
  engine: 'Runs in',

  start: 'Start',
  starting: 'Starting…',
  startIt: 'Start “{name}”',
  stopEnds: 'It gets ten seconds to end.',
  stopKeeps: 'Everything in it stays, and you can start it again here.',
  stopDeletes:
    'It was started with “--rm”, so it is deleted when it ends. What it has stored only in itself is lost.',

  off: 'The containers of this project are not known, because Docker is not running. {file} says that there can be some.',
  denied:
    'The containers of this project are not known, because your user may not ask Docker. {file} says that there can be some.',
} as const
