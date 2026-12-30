import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: `
      export { apps, appGroups, appIds, maxBrief, programs, builtins, presets } from '@fledgent/contracts'
      export { catalogs, createTranslator } from '@fledgent/i18n'
      export { findApps } from './features/apps/find'
    `,
    resolveDir: 'apps/ui/src',
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
})
const {
  apps,
  appGroups,
  appIds,
  maxBrief,
  programs,
  builtins,
  presets,
  catalogs,
  createTranslator,
  findApps,
} = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
)

test('the gallery and the native engine agree on every app and all its dependencies', () => {
  const native = JSON.parse(readFileSync('engines/app/contracts.json', 'utf8'))
  assert.deepEqual(native.apps, apps)
  assert.deepEqual(
    apps.map((a) => a.id),
    [...new Set(appIds)],
  )
  const tools = new Set([...builtins.map((tool) => tool.name), ...presets.map((tool) => tool.id)])
  for (const app of apps) {
    assert.ok(appGroups.includes(app.group), app.id)
    if (app.group === 'setups')
      assert.ok(
        app.tools.every((name) => builtins.some((tool) => tool.name === name)),
        app.id,
      )
    assert.ok(app.brief.length > 0 && app.brief.length <= maxBrief, app.id)
    for (const list of [app.tools, app.programs.map((p) => p.id), app.skills.map((s) => s.id)])
      assert.equal(new Set(list).size, list.length, app.id)
    for (const tool of app.tools) assert.ok(tools.has(tool), app.id + ' ' + tool)
    for (const program of app.programs) assert.ok(programs[program.id], app.id)
    for (const skill of app.skills) {
      if (skill.registry !== 'fledgent') continue
      assert.ok(
        existsSync('engines/skills/bundled/' + skill.id.split('/').at(-1) + '/SKILL.md'),
        skill.id,
      )
    }
  }
})

test('every card has a translated description, outputs and three different examples', () => {
  for (const { messages } of Object.values(catalogs))
    for (const app of apps) {
      const text = (key) => messages.appText[app.id + '_' + key]
      assert.ok(messages.apps['group_' + app.group])
      for (const key of [
        'name',
        'line',
        'about',
        'find',
        'get1',
        'get2',
        'get3',
        'try1',
        'try2',
        'try3',
      ])
        assert.ok(text(key)?.trim(), app.id + ' ' + key)
      assert.equal(new Set(['try1', 'try2', 'try3'].map(text)).size, 3, app.id)
    }
})

test('search finds workflows and project setups in both languages', () => {
  for (const [locale, query, id] of [
    ['en', 'Anki', 'course'],
    ['en', 'interview highlights', 'edit-recording'],
    ['en', 'keyboard audit', 'website-audit'],
    ['vi', 'doi chieu nguon', 'research'],
    ['vi', 'so sanh hai bang', 'spreadsheet'],
    ['en', 'Godot projects', 'godot-project'],
    ['en', 'Steam launch kit', 'steam-page'],
    ['en', 'searchable scans', 'searchable-scans'],
    ['vi', 'kiem tra ban dich game', 'game-localization'],
    ['vi', 'phim nhieu tap', 'animated-series'],
    ['vi', 'phan hoi choi thu', 'playtest-inbox'],
  ]) {
    const found = findApps(query, createTranslator(locale))
    assert.ok(
      found.apps.some((app) => app.id === id),
      query,
    )
  }
})
