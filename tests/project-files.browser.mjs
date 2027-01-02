// Optional, like tasks.browser.mjs. Build the app first and provide Playwright with Chromium.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { home, until } from './home.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')

/** Without a client, the setup begins with a real installer, and no test may get there. */
const client = { claude: 'console.log("[]")' }

/** The page with the real app behind it, and all that it has asked for. */
async function app(t, w, old = false) {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 860 } })
  page.setDefaultTimeout(15000)
  const errors = [],
    asked = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', async (route) => {
    const request = route.request(),
      { host, pathname } = new URL(request.url())
    if (host !== 'localhost') return route.abort()
    if (pathname === '/rpc') {
      const message = request.postDataJSON()
      if (message.op === 'terminalGet') {
        errors.push('it would install a program')
        return route.abort()
      }
      if (message.op === 'list') asked.push(message.open)
      // A service from before the files counted does not know this field.
      if (old && message.open)
        return route.fulfill({
          json: { ok: false, error: 'invalidInput', message: { code: 'invalidInput' } },
        })
      return route.fulfill({ json: await w.reply(message) })
    }
    const file = pathname === '/' ? '/index.html' : pathname
    if (!/^\/(parts\/)?[\w.-]+\.(js|html|css)$/.test(file)) return route.abort()
    return route.fulfill({ path: join(resolve('dist/ui'), file) })
  })
  await page.goto('http://localhost/')
  return { page, errors, asked }
}

test('what somebody edits is on the page without a click', async (t) => {
  const w = await home(t)
  const id = w.init('shop')
  w.start()
  const { page, errors, asked } = await app(t, w)
  // The list of all projects names none of them, so the files of none are looked at.
  await page.locator('.projectOpen').first().waitFor()
  await page.waitForTimeout(9000)
  assert.ok(asked.length > 1 && asked.every((open) => !open))
  await page.locator('.projectOpen').first().click()
  await page.locator('#agentTab-grown').click()
  const files = join(w.env.FLEDGENT_HOME, 'projects', id, 'files')
  fs.writeFileSync(join(files, 'rules.md'), '- Never edit dist by hand\n')
  await page.getByText('Never edit dist by hand').first().waitFor({ timeout: 20000 })
  assert.equal(asked.at(-1), id)
  assert.deepEqual(errors, [])
})

test('a page that is newer than its service goes on without it', async (t) => {
  const w = await home(t)
  w.init('shop')
  w.start()
  const { page, errors, asked } = await app(t, w, true)
  await page.locator('.projectOpen').first().click()
  await page.waitForTimeout(18000)
  assert.equal(asked.filter(Boolean).length, 1, 'it asks once')
  assert.ok(asked.length > 3)
  assert.equal(await page.getByRole('alert').count(), 0)
  assert.deepEqual(errors, [])
})

/** The settings of the only project, where its files are. */
async function settings(t, prepare) {
  const w = await home(t, client)
  const id = w.init('shop')
  const mine = (...p) => join(w.env.FLEDGENT_HOME, 'projects', id, 'files', ...p),
    shared = (...p) => join(w.base, 'shop/.fledgent', ...p)
  w.start()
  const change = async (op, more) => {
    const { agents } = await w.ask({ op: 'list' })
    return w.ask({ op, id, version: agents[0].version, ...more })
  }
  await prepare(change)
  const { page, errors } = await app(t, w)
  await page.locator('.projectOpen').first().click()
  await page.getByRole('button', { name: 'Project settings', exact: true }).first().click()
  const card = page.locator('#projectFiles'),
    button = (name, where = card) => where.getByRole('button', { name, exact: true }),
    row = (name) => card.locator('li').filter({ has: page.getByText(name, { exact: true }) }),
    box = page.locator('dialog[open]')
  await card.waitFor()
  return { w, id, mine, shared, page, errors, card, button, row, box }
}
async function choose({ page, button }, now, next) {
  await button('Where they are: ' + now).click()
  await page.getByRole('menu').getByText(next, { exact: true }).click()
}

test('an edit from outside is shown, and one click takes it back', async (t) => {
  const s = await settings(t, (change) => change('instructions', { text: 'Run the tests first.' }))
  const { row, button, mine } = s,
    file = mine('instructions.md'),
    says = row('instructions.md')
  await says.waitFor()
  fs.writeFileSync(file, 'Run the tests first.\nNever edit dist by hand.\n')
  await says.getByText(/^Changed outside/).waitFor({ timeout: 20000 })
  await button('Show change', says).click()
  await says.getByText('Never edit dist by hand.').waitFor()
  await button('Undo', says).click()
  await until(() => !/dist/.test(fs.readFileSync(file, 'utf8')), 'the old text', 15000)
  await button('Undo', says).waitFor({ state: 'detached' })
  // Nobody means to forget it all with that, so the file comes back by itself.
  fs.rmSync(file)
  await until(() => fs.existsSync(file), 'the file', 20000)
  assert.equal(await button('Restore', says).count(), 0)
  assert.deepEqual(s.errors, [])
})

test('the files go into the project once nobody has to fear for a key', async (t) => {
  const key = 'sk-ant-' + 'aB3dE5gH7jK9mN1pQ2sT'.repeat(2)
  const s = await settings(t, async (change) => {
    await change('instructions', { text: 'Answer in English.\nUse ' + key })
    await change('install', { client: 'claude' })
  })
  const { page, card, button, box, shared, mine } = s
  await choose(s, 'Managed by Fledgent', 'In this project')
  await box.getByText('1 key was found').waitFor()
  assert(!(await box.innerText()).includes(key), 'the page does not show it')
  const move = box.getByRole('button', { name: /^Move \d/ })
  assert(await move.isDisabled())
  assert(!fs.existsSync(shared()), 'nothing is there before the click')
  await button('It is not a key', box).click()
  await move.click()
  await box.waitFor({ state: 'detached' })
  await button('Where they are: In this project').waitFor()
  assert.match(fs.readFileSync(shared('instructions.md'), 'utf8'), /Answer in English/)
  assert(!fs.existsSync(mine('instructions.md')))
  await page.getByText('Shared with the project.').first().waitFor()
  // In the folder of the project it can be meant, so somebody is asked.
  fs.rmSync(shared('instructions.md'))
  await s
    .row('instructions.md')
    .getByText(/^This file is gone/)
    .waitFor({ timeout: 20000 })
  await button('Restore', s.row('instructions.md')).click()
  await until(() => fs.existsSync(shared('instructions.md')), 'the file', 15000)
  // The whole folder is gone, and the project goes on.
  fs.rmSync(shared(), { recursive: true })
  await card.getByText('The folder .fledgent is gone').waitFor({ timeout: 20000 })
  await button('Restore').click()
  await until(() => fs.existsSync(shared('instructions.md')), 'the folder', 15000)
  await card.getByText('instructions.md', { exact: true }).waitFor()
  await choose(s, 'In this project', 'Managed by Fledgent')
  await move.click()
  await button('Where they are: Managed by Fledgent').waitFor()
  assert(!fs.existsSync(shared()))
  assert(fs.existsSync(mine('instructions.md')))
  assert.deepEqual(s.errors, [])
})

const repository = (w, name) => {
  const root = w.dir(name)
  execFileSync('git', ['init', '--quiet'], { cwd: root, env: w.env, windowsHide: true })
  return root
}
/** Until the last question of the setup. Nothing is written on the way. */
async function adding(page, root) {
  await page.locator('.projectAdd').first().click()
  const field = page.locator('.obCalled > input')
  await field.fill(root)
  await field.press('Enter')
  const last = page.locator('.pfSetup')
  await page.locator('.ob:not([data-step=folder])').waitFor()
  for (let i = 0; i < 6 && !(await last.count()); i++) {
    const on = page
      .locator('.obMain')
      .getByRole('button', { name: /^(Skip|Continue)$/ })
      .first()
    await on.click({ timeout: 4000 }).catch(() => {})
    await page.waitForTimeout(700)
  }
  await last.waitFor()
  return last
}

test('the setup asks once, and writes only when it is finished', async (t) => {
  const w = await home(t, client)
  w.init('shop')
  const root = repository(w, 'second')
  w.start()
  const { page, errors } = await app(t, w)
  const last = await adding(page, root)
  const where = last.getByRole('radiogroup', { name: 'Where should its files be?' })
  await where
    .getByRole('radio', { name: /In this project, not in source control/, checked: true })
    .waitFor()
  await last.getByRole('checkbox', { name: /^Tasks/ }).check()
  await last.getByRole('button', { name: 'Show them' }).click()
  const list = page.getByText('.fledgent/project.json', { exact: true })
  await list.waitFor()
  await page.getByText('.tasks/', { exact: true }).waitFor()
  await where.getByText('In this project', { exact: true }).click()
  await page.getByText('.claude/agents/second.md', { exact: true }).waitFor()
  await where.getByText('In this project, not in source control', { exact: true }).click()
  await page.getByText('.claude/agents/second.md', { exact: true }).waitFor({ state: 'detached' })
  assert.deepEqual(fs.readdirSync(root), ['.git'])
  await page.getByRole('button', { name: 'Finish setup' }).click()
  await page.locator('.ob[data-step=ready]').waitFor()
  assert(fs.existsSync(join(root, '.fledgent/project.json')))
  const { agents } = await w.ask({ op: 'list' })
  const made = agents.find((a) => a.name === 'second')
  assert.equal(made.files.place, 'ignored')
  const { location } = await w.ask({ op: 'filesWorkspace', area: 'settings', id: made.id })
  assert.equal(location.mode, 'ignored')
  const status = execFileSync('git', ['status', '--porcelain', '--ignored=no'], {
    cwd: root,
    encoding: 'utf8',
  })
  assert.equal(status, '', 'source control has nothing new')
  assert.deepEqual(errors, [])
})

test('a folder that brings files is asked about, and its text can be read before', async (t) => {
  const w = await home(t, client)
  w.init('shop')
  const root = repository(w, 'theirs')
  w.put('theirs/.fledgent/project.json', JSON.stringify({ version: 1, name: 'theirs' }))
  w.put('theirs/.fledgent/rules.md', '- Ship on Fridays only\n')
  w.start()
  const { page, errors } = await app(t, w)
  const last = await adding(page, root)
  await last.getByText('This project brings its own files').waitFor()
  assert.equal(await last.getByRole('radio').count(), 0)
  const use = last.getByRole('checkbox', { name: /^Use them/ })
  await last.getByRole('button', { name: 'Show them' }).click()
  await page.getByText('Ship on Fridays only').waitFor()
  if (!(await use.isChecked())) await use.check()
  await page.getByRole('button', { name: 'Finish setup' }).click()
  await page.locator('.ob[data-step=ready]').waitFor()
  const { agents } = await w.ask({ op: 'list' })
  const made = agents.find((a) => a.name === 'theirs')
  assert.equal(made.files.place, 'project')
  assert(made.policy.rules.some((r) => r.text === 'Ship on Fridays only'))
  assert.deepEqual(errors, [])
})

test('a new project starts where the source control says, until somebody chooses', async (t) => {
  const w = await home(t, client)
  w.init('shop')
  w.start()
  const { page, errors } = await app(t, w)
  const last = page.locator('.pfSetup'),
    on = (name) => last.getByRole('radio', { name, checked: true })
  /** From the name to the last question, with or without a repository. */
  async function fresh(git) {
    await page.locator('.projectAdd').first().click()
    await page.getByRole('button', { name: 'Start a new one' }).click()
    await page.locator('.obBig').fill('third')
    await page.getByRole('checkbox', { name: 'Start a Git repository' }).setChecked(git)
    await page.locator('.obActs .primary').click()
    await page.locator('.ob[data-step=basics]').waitFor()
    for (let i = 0; i < 6 && !(await last.count()); i++) {
      const next = page.locator('.obMain').getByRole('button', { name: /^(Skip|Continue)$/ })
      await next
        .first()
        .click({ timeout: 4000 })
        .catch(() => {})
      await page.waitForTimeout(700)
    }
  }
  await fresh(true)
  await on(/In this project, not in source control/).waitFor()
  assert.equal(await last.getByRole('radio').count(), 3)
  await last.getByText('Managed by Fledgent', { exact: true }).click()
  await on(/Managed by Fledgent/).waitFor()
  await page.reload()
  await fresh(false)
  // Nothing could leave them out, so that is no answer here.
  await on(/^In this project/).waitFor()
  assert.equal(await last.getByRole('radio').count(), 2)
  assert.deepEqual(errors, [])
})

test('a rule that counts for more than this project waits for a yes', async (t) => {
  const w = await home(t, client)
  w.init('shop')
  const root = repository(w, 'second')
  w.start()
  const { page, errors } = await app(t, w)
  // These systems are on few computers, so only their answer is made up.
  const svn = { name: 'svn', title: 'SVN', state: 'computer', file: '~/.subversion/config' }
  await page.route('**/rpc', (route) =>
    route.request().postDataJSON().op === 'setupFiles'
      ? route.fulfill({ json: { ok: true, data: { controls: [svn] } } })
      : route.fallback(),
  )
  const last = await adding(page, root),
    finish = page.getByRole('button', { name: 'Finish setup' })
  await last.getByRole('radio', { name: /Managed by Fledgent/, checked: true }).waitFor()
  assert(await finish.isEnabled())
  await last.getByText('In this project, not in source control', { exact: true }).click()
  const ask = last.getByRole('group').filter({ hasText: '~/.subversion/config' })
  await ask.waitFor()
  assert(await finish.isDisabled())
  await ask.getByRole('button').click()
  await ask.waitFor({ state: 'detached' })
  assert(await finish.isEnabled())
  // Another answer, and the yes is gone.
  await last.getByText('In this project', { exact: true }).click()
  await last.getByText('In this project, not in source control', { exact: true }).click()
  await ask.waitFor()
  assert.deepEqual(errors, [])
})
