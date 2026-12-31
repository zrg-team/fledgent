import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: `
      export { picturesOf } from './features/agents/AgentAvatars'
      export { projectPose, projectScenes } from './features/agents/projectPose'
      export { Bot, defaultIcon } from './components/Brand'
      export { iconShapes } from '@fledgent/contracts'
    `,
    resolveDir: 'apps/ui/src',
  },
  platform: 'node',
  format: 'esm',
  jsx: 'automatic',
  bundle: true,
  write: false,
})
const { picturesOf, Bot, defaultIcon, iconShapes, projectPose, projectScenes } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)
const draw = (icon) => renderToStaticMarkup(createElement(Bot, { icon, n: 0 }))

test('a waiting session takes priority over work and the saved icon stays intact', () => {
  const icon = { ...defaultIcon(0), motion: 'float', working: 'dance', waiting: 'shake' }
  const agents = [{ id: 'a', icon }, { id: 'b' }]
  const working = { agent: 'a', look: { state: 'working' } }
  const waiting = { agent: 'a', look: { state: 'waiting' } }
  const afternoon = new Date(2026, 2, 10, 15)
  const active = (sessions) => picturesOf(agents, sessions, {}, afternoon).get('a').icon.motion
  assert.equal(active([working]), 'dance')
  assert.equal(active([waiting, working]), 'shake')
  assert.equal(active([working, waiting]), 'shake')
  assert.equal(active([working, { ...waiting, ended: { code: 0 } }]), 'dance')
  assert.equal(active([{ ...waiting, agent: 'b' }]), 'float')
  assert.equal(active([]), 'float')
  assert.equal(icon.motion, 'float')
  assert.equal(picturesOf([...agents].reverse(), [working]).get('a').icon.motion, 'dance')
})

test('original icons still cycle and every character has a distinct silhouette and animated eyes', () => {
  assert.deepEqual(defaultIcon(0), defaultIcon(4))
  const bodies = iconShapes.map((shape) => {
    const svg = draw({ ...defaultIcon(1), shape, color: '#0f7aff' })
    assert.match(svg, /class="spriteEyes"/)
    assert.match(svg, /fill="#0f7aff"/)
    return svg.match(/<path [^>]*d="([^"]+)"/)[1]
  })
  assert.equal(new Set(bodies).size, iconShapes.length)
})

test('a drawing uses the agent palette and skips transparent cells', () => {
  const svg = draw({
    ...defaultIcon(0),
    motion: 'spin',
    color: '#123456',
    accent: '#ab12cd',
    eyes: '#fe5712',
    pixels: '001234'.padEnd(256, '0'),
  })
  assert.match(svg, /data-motion="spin"/)
  assert.doesNotMatch(svg, /spriteEyes/)
  assert.deepEqual(
    [...svg.matchAll(/fill="(#[a-f0-9]+)"/g)].map((m) => m[1]),
    ['#123456', '#ab12cd', '#fe5712', '#ffffff'],
  )
  assert.match(svg, /M2 0h1v1h-1z/)
})

const night = new Date(2026, 2, 10, 23)
const projects = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
const working = {
  agent: 'a',
  id: 'one',
  client: 'codex',
  resume: 'k',
  look: { state: 'working', tasks: [] },
}

test('work wakes only its own project and is shared wherever the same icon appears', () => {
  const waiting = { agent: 'b', look: { state: 'waiting', tasks: [] } }
  const pictures = picturesOf(projects, [working, waiting], {}, night)
  assert.equal(pictures.get('a').scene, 'working')
  assert.equal(pictures.get('a').icon.face, 'focus')
  assert.equal(pictures.get('b').scene, 'waiting')
  assert.equal(pictures.get('c').scene, 'sleep')
  assert.equal(pictures.get('c').icon.face, 'sleepy')
  assert.equal(
    picturesOf(projects, [{ ...working, ended: { code: 0 } }], {}, night).get('a').scene,
    'sleep',
  )
  assert.equal(picturesOf(projects, [], {}, new Date(2026, 0, 1, 13)).get('b').scene, 'party')
})

test('the main menu animates working projects even with a custom working motion', () => {
  const icon = { ...defaultIcon(0), working: 'dance' }
  const agents = [{ id: 'a', icon }, { id: 'b' }, { id: 'c' }]
  const jobs = { works: [{ id: 'b', phase: 'testing' }] }
  const menu = (sessions) => {
    const pictures = picturesOf(agents, sessions, jobs, night)
    return [...pictures.values()].map((props) => renderToStaticMarkup(createElement(Bot, props)))
  }
  const [custom, testing, idle] = menu([working])
  assert.match(custom, /data-working="true"/)
  assert.match(custom, /data-motion="dance"/)
  assert.match(testing, /data-working="true"/)
  assert.doesNotMatch(idle, /data-working=/)
  assert.doesNotMatch(menu([working, { agent: 'a', look: { state: 'waiting' } }])[0], /data-working=/)
})

test('scans, background tasks, notices and outside sessions are scoped to a project', () => {
  const from = (extra, sessions = []) =>
    Array.from(picturesOf(projects, sessions, extra, night).values(), (x) => x.scene)
  const works = [{ id: 'b', phase: 'learning' }, { phase: 'testing' }]
  assert.deepEqual(from({ works, notice: { id: 'c', op: 'useApp' } }, [working]), [
    'working',
    'learning',
    'done',
  ])
  assert.deepEqual(
    from({ works: [...works, { id: 'b', op: 'scan' }], notice: { id: 'a', failed: 'retry' } }),
    ['error', 'multitasking', 'sleep'],
  )
  const live = [{ state: 'working', tasks: [], doing: { act: 'web' } }]
  assert.deepEqual(from({ liveProject: 'c', live }), ['sleep', 'sleep', 'searching'])
  assert.deepEqual(from({ liveProject: 'c', live, outside: [] }), ['sleep', 'sleep', 'sleep'])
  const background = ['b', 'c'].map((agent) => ({ agent, state: 'working' }))
  assert.deepEqual(from({ liveProject: 'c', live, background }), ['sleep', 'working', 'searching'])
  assert.deepEqual(
    from(
      {
        outside: [
          { agent: 'a', state: 'working', key: 'k', client: 'codex' },
          { agent: 'b', state: 'waiting' },
          { state: 'working' },
        ],
      },
      [working],
    ),
    ['working', 'waiting', 'sleep'],
  )
  assert.deepEqual(
    from({ works: [{ id: 'c', op: 'testSkills' }] }, [
      { ...working, look: { state: 'idle', tasks: [{ kind: 'command' }] } },
    ]),
    ['working', 'sleep', 'testing'],
  )
})

test('manual choices, still mode and custom drawings survive automatic activity', () => {
  const icon = Object.freeze({
    ...defaultIcon(2),
    motion: 'pulse',
    pixels: '1200'.repeat(64),
    accent: '#a2fbfe',
    hover: 'flip',
  })
  for (const scene of projectScenes) {
    const pose = projectPose(icon, scene)
    assert.equal(pose.scene, scene)
    assert.equal(pose.icon.pixels, icon.pixels)
    assert.equal(pose.icon.accent, icon.accent)
    assert.equal(pose.icon.hover, icon.hover)
    assert.equal(pose.icon.face, undefined)
    const rendered = renderToStaticMarkup(createElement(Bot, { n: 1, ...pose }))
    assert.ok(rendered.includes('data-scene="' + scene + '"'))
    assert.doesNotMatch(rendered, /spriteEyes/)
  }
  assert.equal(projectScenes.length, 20)
  assert.match(
    renderToStaticMarkup(createElement(Bot, { n: 1, ...projectPose(icon, 'learning') })),
    /bitProp/,
  )
  for (const manual of [
    { ...icon, adaptive: false },
    { ...icon, motion: 'none' },
  ]) {
    for (const scene of projectScenes) assert.deepEqual(projectPose(manual, scene), { icon: manual })
  }
  const chosen = { ...icon, working: 'none', waiting: 'jump' }
  assert.equal(projectPose(chosen, 'testing').icon.motion, 'none')
  assert.equal(projectPose(chosen, 'waiting').icon.motion, 'jump')
  assert.equal(projectPose({ ...chosen, adaptive: false }, 'waiting').icon.motion, 'jump')
  assert.equal(projectPose(icon, 'idle').icon, icon)
})
