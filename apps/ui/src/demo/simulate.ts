import {
  type Policy,
  type View,
  clients,
  clientFacts,
  type Client,
  each,
  emptyScan,
  isRunning,
  minExamples,
  maxSkills021,
  builtins,
  presetOf,
  type Note,
  type Progress,
  type Route,
  type Snapshot,
  type Request,
  onDemand,
  usesFreehand,
  type OnDemand,
} from '@fledgent/contracts'
import { isInstalled } from './get'
import { AppError, message } from '@fledgent/i18n'
import { recent } from '../lib/dates'
import { simulateApp, simulateDrop, suggested } from './apps'
import { inTest, sampleDocuments, samplePayments, simulateDocuments } from './documents'
import {
  addSample,
  advance,
  beginDrafts,
  beginSessions,
  endSessions,
  opOf,
  stopTests,
} from './evaluation'
import { folderAt } from './folders'
import { allowSample, growDocuments, growRules } from './grow'
import { sampleKit, sampleLearned, simulateKit } from './kit'
import { sampleLog } from './log'
import { openRuns } from './runs'
import { addFolder, shareMemory } from './memory'
import { changeMemory, isMemory, tidiesItself } from './tidy'
import { activity, atlas, sampleTools } from './sample'
import { switchBuilds } from './live'
import { sampleMessages } from './messages'
import { foundIn, lookIn, setUpSample } from './setup'
import { changeStorage } from './storage'
import { alikeSample, settleSample } from './sync'
import { sampleTypes } from './work'
import { dropSample } from './terminals'
import { refreshUsage, sampleModels, usageOf } from './usage'
import { briefOf, lookOf, placeSample, planOf, sampleStates, writtenOf } from './written'

const undo = new Map<string, { policy: Policy; usage: View['usage'] }[]>()

function agent(
  name: string,
  client: Client,
  n: number,
  root = '~/Projects/' + name,
  empty = false,
): View {
  const now = Date.now(),
    enabled = !empty && n !== 2
  const scan: View['scan'] = emptyScan()
  if (!empty) {
    scan.at = now - 124000
    scan.examples = n === 2 ? 2 : 5
    scan.gaps = { quiet: 21, unproven: 14, unmatched: 6 }
    for (const [i, date] of recent(14).entries()) {
      const count = Math.max(1, [2, 6, 5, 8, 7, 11, 6, 4, 9, 12, 9, 14, 10, 13][i] - n)
      const claude = Math.round(count * 0.5),
        codex = Math.round(count * 0.32)
      const [a, b, c] = activity[i] ?? [0, 0, 0]
      scan.daily[date] = {
        ...each(() => 0),
        ...(n === 0
          ? { claude: a, codex: b, opencode: c }
          : { claude, codex, opencode: count - claude - codex }),
      }
      for (const c of clients) scan.totals[c] += scan.daily[date][c]
    }
  }
  // The sample's two automatic checks share their first three session IDs.
  // Only the demo knows which days to assign to those example sessions.
  scan.verification = Object.keys(scan.daily)
    .filter((date) => scan.daily[date][client] > 0)
    .slice(-4)
    .map((day, i) => {
      const commands: Record<string, { passes: number; fails: number }> = {
        'pnpm test': { passes: 1, fails: 0 },
      }
      if (i < 3) commands['pnpm lint'] = { passes: 1, fails: 0 }
      return { day, client, clean: 1, mixed: 0, failed: 0, limited: 0, commands }
    })
  const samples =
    [[], ['{{demo.ruleIntegration}}', '{{demo.ruleApiShape}}'], ['{{demo.ruleSeparateData}}']][n] || []
  const primary = structuredClone(atlas)
  // Two more synthetic approvals for exercising the full map in the standalone demo.
  if (n === 0 && !empty) {
    for (const [name, title, file, lines] of [
      ['doc-api', '{{demo.apiTitle}}', 'docs/API.md', ['{{demo.apiStatus}}', '{{demo.apiContract}}']],
      [
        'doc-review',
        '{{demo.reviewTitle}}',
        'CONTRIBUTING.md',
        ['{{demo.reviewLint}}', '{{demo.reviewResults}}'],
      ],
    ] as const) {
      const refs = lines.map((line, i) => ({ id: file + '#L' + (i + 1), line }))
      const rev = primary.rev++
      const at = rev === 8 ? -290000 : -195000
      primary.policy.skills!.push({
        name,
        description: title,
        origin: 'resource',
        file,
        body: '## ' + title + '\n- ' + lines.join('\n- '),
        source_trajectories: refs.map((r) => r.id),
        proof: {
          refs,
          processed: refs.length,
          at,
          inputRev: rev,
          appliedRev: rev + 1,
          appliedAt: at + 44000,
        },
      })
    }
  }
  for (const skill of primary.policy.skills ?? [])
    if (skill.proof) {
      skill.proof.at += now
      skill.proof.appliedAt = (skill.proof.appliedAt ?? 0) + now
    }
  return {
    usage:
      n === 0 && !empty
        ? [
            {
              name: 'doc-api',
              action: 'read',
              client: 'codex',
              count: 2,
              last: now - 39000,
            },
            {
              name: 'doc-mobile-f85d172a9',
              action: 'read',
              client: 'claude',
              count: 1,
              last: now - 90000,
            },
            {
              name: 'verify-atlas-demo',
              action: 'loaded',
              client: 'claude',
              count: 1,
              last: now - 88000,
            },
          ]
        : [],
    name,
    client,
    id: 'demo-' + n,
    root,
    rev: empty ? 0 : 12 - n,
    version: 0,
    canUndo: false,
    running: enabled,
    freehand: {
      ready: true,
      commands: ['git', 'pnpm', 'rg', 'node', 'gh'],
      runners: ['npx', 'uvx'],
      routes: [
        ...builtins.map(
          (b, i): Route => ({
            key: (i + 4).toString(16).padStart(32, '0'),
            origin: 'builtin',
            name: b.name,
            tool: b.tool,
            description: b.description,
            transport: 'stdio',
            enabled: false,
            scope: 'user',
          }),
        ),
        {
          key: '1'.repeat(32),
          name: 'github',
          description: '{{demo.githubServer}}',
          scope: 'user',
          origin: 'claude',
          used: true,
          transport: 'http',
          enabled: !empty,
        },
        {
          key: 'a'.repeat(32),
          name: 'linear',
          description: 'Linear',
          scope: 'user',
          origin: 'claude',
          used: true,
          native: { code: 'oauthRequired', text: '' },
          transport: 'http',
          enabled: false,
          issue: { code: 'oauthRequired', text: '' },
        },
        {
          key: '2'.repeat(32),
          name: 'playwright',
          description: '{{demo.playwrightServer}}',
          scope: 'user',
          origin: 'codex',
          used: true,
          transport: 'stdio',
          enabled: !empty && n === 0,
        },
        {
          key: '3'.repeat(32),
          name: 'docs',
          description: '{{demo.docsServer}}',
          scope: 'user',
          origin: 'opencode',
          used: true,
          transport: 'http',
          enabled: false,
        },
      ],
    },
    available: each(isInstalled),
    profiles: each((c) => ({
      path: clientFacts[c].profile.replace('{name}', name),
      state: !empty && (c === client || (n === 0 && c === 'codex')) ? 'ready' : 'absent',
    })),
    scan,
    settings: {
      ...{ source: 'all', enabled, poll: scan.at, error: '', interval: 3600, onDemand: 'all' },
      ...(n === 0 && !empty && { messages: true }),
    },
    pending: [
      ...(n === 1 && !empty ? [noted] : []),
      ...(empty ? [] : samples).map(
        (text, i): Note => ({
          id: 'n' + i,
          text,
          source: 'history',
          sessions: Array.from(
            { length: 4 - i },
            (_, j) => clients[i] + '-' + (11034334343 + j * 918273).toString(16),
          ),
        }),
      ),
    ],
    policy: {
      skills: n === 1 && !empty ? [samplePayments(now).skill] : [],
      blocked: [],
      rules: n === 1 && !empty ? [{ ...kept, since: now - 9 * 86400000 }] : [],
      checks: [],
      automatic: empty
        ? []
        : ['pnpm test', 'pnpm lint'].map((command, i) => ({
            id: 'c' + i,
            command,
            passes: 4 - i,
            fails: 0,
            sessions: Array.from(
              { length: 4 - i },
              (_, j) => client + '-' + (145676540 + j * 432).toString(16),
            ),
          })),
    },
    ...(n === 0 && !empty ? { ...primary, documents: sampleDocuments(now), kit: sampleKit(now) } : {}),
    ...(n === 1 && !empty && { documents: samplePayments(now).documents, against: { n9: 'r0' } }),
    ...(n > 0 && !empty && { kit: { at: now - 3600000, days: 90, removed: [], skills: [] } }),
    events: sampleLog(n, client, empty),
  }
}

/** A rule that the user has approved, and what an agent has noted later against it. */
const kept: Note = {
    id: 'r0',
    text: '{{demo.rulePnpm}}',
    source: 'history',
    sessions: ['codex-29a1c07'],
  },
  noted: Note = { id: 'n9', text: '{{demo.ruleNpm}}', source: 'agent', sessions: [] }

/** Before one of the two features changes, both are written down as they count now. */
function turn(a: View, change: { onDemand?: OnDemand; freehand?: boolean }) {
  const now = { onDemand: onDemand(a), freehand: usesFreehand(a) }
  a.settings = { ...a.settings, ...now, ...change }
}
/** What the sessions of this project do without. The clients keep it. */
function useSample(a: View, r: Extract<Request, { op: 'serverUse' | 'skillUse' }>) {
  if (r.op === 'skillUse') {
    const others = a.unusedSkills?.filter((name) => !r.skills.includes(name)) ?? []
    a.unusedSkills = r.used ? others : [...others, ...r.skills]
    return r.skills.join(', ')
  }
  const route = a.freehand!.routes!.find((x) => x.key === r.key)!
  route.used = r.used
  if (!r.used) route.enabled = false
  return route.name
}

let db: Snapshot | undefined
// The first three ids belong to the sample projects, even after one is removed.
let nextAgent = 3

export function simulate(r: Request) {
  const first = !db
  db ??= {
    cli: 'fledgent',
    vault: { unlocked: false, count: 0 },
    rates: [
      { client: 'claude', model: sampleModels[0], input: 3, output: 15, read: 0.3, write: 3.75 },
      { client: 'codex', model: sampleModels[1], input: 2, output: 10, read: 0.2, write: 0 },
    ],
    unreadable: [{ name: 'archive', root: '/projects/archive', problem: message('projectJson') }],
    agents: [
      agent('atlas-demo', 'claude', 0),
      agent('payments-api', 'codex', 1),
      agent('notes-app', 'opencode', 2),
    ],
  }
  if (first) {
    // One project was set up with an app, so that its page and its card on the map have something to show.
    const { id, version } = db.agents[0]!
    simulateApp(db.agents[0]!, { op: 'useApp', id, version, app: 'landing-page', client: 'claude' })
    beginDrafts(db.agents[0]!, [inTest], 'claude', false, 9000)
    for (const [name, mode] of sampleTypes)
      db.agents.push({ ...agent(name, 'claude', nextAgent++), mode })
    for (const name of sampleStates) db.agents.push(agent(name, 'claude', nextAgent++))
  }
  for (const a of db.agents) catchUp(a)
  if (r.op === 'unlockVault' || r.op === 'lockVault' || r.op === 'changePasscode') {
    if (db.vault?.count) db.vault.unlocked = r.op !== 'lockVault'
    return structuredClone(db)
  }
  if (r.op === 'create') {
    const newItem = agent(r.name, r.client ?? suggested(db.agents), nextAgent++, r.root, true)
    if (r.icon) newItem.icon = r.icon
    newItem.settings = { ...newItem.settings, freehand: false, onDemand: 'all' }
    for (const route of db.agents[0]?.freehand?.routes || [])
      if (route.localId) newItem.freehand?.routes?.push({ ...route, enabled: false })
    if (r.files) placeSample(newItem, r.files)
    db.agents.push(newItem)
    addFolder(newItem.id, newItem.name, folderAt(newItem.root)?.notes)
  }
  if (r.op === 'removeAgent') {
    db.agents = db.agents.filter((a) => a.id !== r.id)
    dropSample(r.id)
    return structuredClone(db)
  }
  if (r.op === 'saveMcp' || r.op === 'deleteMcp' || r.op === 'forgetMcpKey') {
    const replace = r.op === 'saveMcp' ? r.replace : r.localId
    const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('')
    if (
      r.op === 'saveMcp' &&
      db.agents[0].freehand?.routes?.some(
        (x) => x.localId && x.localId !== replace && x.name === r.spec.name,
      )
    )
      throw new AppError('nameTaken')
    for (const arm of db.agents) {
      const routes = arm.freehand!.routes!.filter((x) => !replace || x.localId !== replace)
      if (r.op === 'forgetMcpKey') {
        const old = arm.freehand!.routes!.find((x) => x.localId === r.localId)
        if (old) routes.unshift({ ...old, localId: key, key, locked: false, enabled: false })
      }
      if (r.op === 'saveMcp')
        routes.push({
          name: r.spec.name,
          description: r.spec.description,
          preset: presetOf(r.spec)?.id,
          transport: r.spec.transport,
          origin: 'local',
          scope: 'user',
          localId: key,
          locked: !!r.protect,
          ...(r.protect && { bound: { code: 'mcpKeyOnDemand', text: '' } }),
          key,
          enabled: !!r.enable && arm.id === r.id,
        })
      arm.freehand!.routes = routes
    }
    const count = db.agents[0].freehand?.routes?.filter((r) => r.locked).length ?? 0
    db.vault = {
      count,
      unlocked: count > 0 && (!!db.vault?.unlocked || (r.op === 'saveMcp' && !!r.protect)),
    }
    return structuredClone(db)
  }
  if (r.op === 'routeTools') {
    const route = db.agents.find((x) => x.id === r.id)?.freehand?.routes?.find((x) => x.key === r.key)
    if (route) route.tools = sampleTools[route.name] ?? (route.preset ? sampleTools.docs : [])
    return structuredClone(db)
  }
  if (r.op === 'price') {
    db.rates = (db.rates || []).filter((x) => x.client !== r.rate.client || x.model !== r.rate.model)
    if (!r.remove) db.rates.push(r.rate)
    return structuredClone(db)
  }
  if (r.op === 'storageChange' || r.op === 'storageClean')
    return { ...structuredClone(db), storage: changeStorage(r) }
  if (isMemory(r)) {
    const memory = changeMemory(r)
    for (const a of db.agents) a.memoryAuto = tidiesItself(a.id)
    return { ...structuredClone(db), memory }
  }
  if (r.op === 'costScan') {
    refreshUsage()
    return structuredClone(db)
  }
  if ('id' in r) {
    const a = db.agents.find((x) => x.id === r.id)!
    const skills = a.policy.skills ?? []
    if (!a.settings.allowMoreSkills && skills.length <= maxSkills021) {
      const names = new Set(skills.map((s) => s.name))
      if (r.op === 'testDrafts' || (r.op === 'documentDraft' && r.accept))
        for (const name of r.names) names.add(name)
      if (r.op === 'resolve' && r.accept && a.trial?.skill) names.add(a.trial.skill.name)
      if (names.size > maxSkills021) throw new AppError('skillCompatibility')
    }
    if (r.op === 'allowMoreSkills') {
      a.settings.allowMoreSkills = true
      a.version++
      return structuredClone(db)
    }
    if (r.op === 'setIcon') {
      if (r.icon) a.icon = r.icon
      else delete a.icon
      a.version++
      return structuredClone(db)
    }
    if (r.op === 'setMode') {
      a.mode = r.mode
      a.version++
      return structuredClone(db)
    }
    if (r.op === 'syncShare') {
      shareMemory(a.id, r.on)
      a.sync = { ...a.sync, share: r.on }
      a.events.unshift({ at: Date.now(), rev: a.rev, kind: r.op, detail: r.on ? 'on' : 'off' })
      a.version++
      return { ...structuredClone(db), memory: { id: null, token: null } }
    }
    if (
      r.op === 'syncSolve' ||
      r.op === 'syncUndo' ||
      r.op === 'syncLeave' ||
      r.op === 'syncAuto' ||
      r.op === 'setUp'
    ) {
      if (r.op === 'setUp') setUpSample(a, r)
      else settleSample(a, r)
      a.version++
      return structuredClone(db)
    }
    const stack = undo.get(a.id) || []
    if (r.op === 'sleepAuto') a.sleepAuto = r.enabled
    const save = () => stack.push(structuredClone({ policy: a.policy, usage: a.usage }))
    if (r.op === 'drive' && a.trial) {
      beginSessions(a, r.client)
      endSessions(a, save)
    }
    if (r.op === 'testDrafts') beginDrafts(a, r.names, r.client)
    if (r.op === 'stopTests') stopTests(a)
    if (r.op === 'grow') allowSample(a, r)
    if (r.op === 'scan' || r.op === 'quickLearn' || (r.op === 'grow' && r.now && r.sessions)) {
      a.scan.at = Date.now()
      a.scan.examples ??= 5
      if (a.grow?.sessions && a.pending.length) {
        stack.push(structuredClone({ policy: a.policy, usage: a.usage }))
        growRules(a)
      }
    }
    const learns = r.op === 'quickLearn' || (r.op === 'grow' && r.now && r.sessions)
    if (r.op === 'distill' || (learns && !a.trial && a.scan.examples! >= minExamples)) {
      const sleep = r.op !== 'distill'
      a.trial = {
        mode: sleep ? 'sleep' : 'resource',
        ...(sleep && a.grow?.sessions && { auto: true }),
        state: sleep ? 'waiting' : 'review',
        rev: a.rev,
        round: 1,
        answers: {},
        examples: sleep
          ? ['navigation', 'dashboard', 'login', 'menu', 'account'].map((x, i) => ({
              client: 'claude' as const,
              id: 'demo-' + (i + 1),
              intent: 'Test the ' + x + ' module',
              expected: 'pnpm test',
            }))
          : [],
        requests: sleep
          ? ['navigation', 'dashboard', 'login', 'menu', 'account'].map((x, i) => ({
              id: 'mock' + i,
              prompt: 'Test the ' + x + ' module',
              max_tokens: 128,
            }))
          : [],
        train: ['demo-1', 'demo-2', 'demo-3'],
        validation: ['demo-4', 'demo-5'],

        skill:
          r.op !== 'distill'
            ? undefined
            : {
                name: 'doc-demo',
                file: r.file,
                origin: 'resource',
                description: r.query,
                body:
                  '## {{demo.example}} · ' +
                  r.query +
                  '\n- {{demo.draftTests}}\n- {{demo.draftNavigation}}',
                source_trajectories: [r.file + '#L3', r.file + '#L5'],
                proof: {
                  at: Date.now(),
                  inputRev: a.rev,
                  processed: 3,
                  omitted: [r.file + '#L4'],
                  refs: [
                    { id: r.file + '#L3', line: '{{demo.draftTests}}' },
                    { id: r.file + '#L5', line: '{{demo.draftNavigation}}' },
                  ],
                },
              },
      }
    }
    if (a.grow?.sessions && a.trial?.auto && !isRunning(a.evaluation?.sessions))
      beginSessions(a, a.client, true)
    if (r.op === 'readDocuments' || r.op === 'documents' || r.op === 'documentDraft') {
      for (const skill of simulateDocuments(a, r)) addSample(a, skill, save)
    }
    if (a.grow?.documents && (r.op === 'grow' || r.op === 'readDocuments' || r.op === 'documents')) {
      const before = structuredClone({ policy: a.policy, usage: a.usage }),
        { rev } = a
      if (r.op === 'grow' && r.documents) simulateDocuments(a, { ...r, op: 'readDocuments' })
      growDocuments(a, r.op === 'documents' && r.remove ? [r.remove] : [])
      if (a.rev !== rev) stack.push(before)
    }
    if (
      r.op === 'checkSkills' ||
      r.op === 'testSkills' ||
      r.op === 'removeSkills' ||
      r.op === 'restoreSkill' ||
      r.op === 'keepSkill' ||
      r.op === 'installSkill'
    )
      simulateKit(a, r)
    if (r.op === 'resolve') {
      if (r.accept && a.trial?.skill) addSample(a, a.trial.skill, save)
      delete a.trial
    }
    if (r.op === 'useApp' || r.op === 'dropApp') {
      const before = structuredClone({ policy: a.policy, usage: a.usage })
      if (r.op === 'useApp') simulateApp(a, r)
      else simulateDrop(a, r)
      stack.push(before)
      a.rev++
    }
    if (r.op === 'removeSkill') {
      stack.push(structuredClone({ policy: a.policy, usage: a.usage }))
      a.rev++
      a.policy.skills = a.policy.skills?.filter((s) => s.name !== r.name)
    }
    if (r.op === 'auto') {
      a.settings = { ...a.settings, source: r.source, enabled: r.enabled, interval: r.interval }
      a.running = r.enabled
    }
    if (r.op === 'freehand') turn(a, { freehand: r.enabled })
    if (r.op === 'messages') {
      a.settings.messages = r.enabled
      if (!r.enabled) sampleMessages.stop(a.id)
    }
    if (r.op === 'messageLimit') a.settings.messageLimit = r.most ?? undefined
    if (r.op === 'builds') {
      a.settings.builds = r.enabled
      switchBuilds(a.id, r.enabled)
    }
    if (r.op === 'onDemand') turn(a, { onDemand: r.enabled ? 'all' : 'off' })
    const named =
      r.op === 'runDefaults'
        ? r.client
        : r.op === 'serverUse' || r.op === 'skillUse'
          ? useSample(a, r)
          : ''
    if (r.op === 'runDefaults') {
      if (r.makeDefault) a.client = r.client
      const defaults = (a.settings.runDefaults ??= {})
      if (r.options.model || r.options.effort) defaults[r.client] = r.options
      else delete defaults[r.client]
    }
    if (r.op === 'autoProfiles') {
      a.settings.autoProfiles = r.enabled
      a.events.unshift({ at: Date.now(), rev: a.rev, kind: r.op, detail: r.enabled ? 'on' : 'off' })
      if (r.enabled) {
        for (const c of clients) {
          if (a.profiles[c].state !== 'stale') continue
          a.profiles[c].state = 'ready'
          a.events.unshift({ at: Date.now(), rev: a.rev, kind: 'profileUpdated', detail: c })
        }
      }
      a.version++
      return structuredClone(db)
    }
    if (r.op === 'route') {
      const row = a.freehand?.routes?.find((row) => row.key === r.key)
      if (row) row.enabled = r.enabled
    }
    if (r.op === 'instructions') {
      if (r.decisions) {
        const { picks, separate, reopen } = r.decisions
        if (picks.length) settleSample(a, { op: 'syncSolve', id: a.id, version: a.version, picks })
        for (const gap of [...separate, ...reopen]) {
          if (a.sync?.solved) a.sync.solved = a.sync.solved.filter((s) => s.id !== gap)
          settleSample(a, {
            op: 'syncLeave',
            id: a.id,
            version: a.version,
            gap,
            back: reopen.includes(gap),
          })
        }
      }
      if ((a.policy.instructions ?? '') !== r.text)
        stack.push(structuredClone({ policy: a.policy, usage: a.usage }))
      a.rev++
      if (r.text) a.policy.instructions = r.text
      else delete a.policy.instructions
    }
    if (r.op === 'relocateProject') {
      a.root = r.root
      a.folderGone = false
    }
    if (r.op === 'install' || r.op === 'restoreProfile') a.profiles[r.client].state = 'ready'
    if (r.op === 'rollback' && stack.length) {
      if (
        !a.settings.allowMoreSkills &&
        skills.length <= maxSkills021 &&
        (stack.at(-1)?.policy.skills?.length ?? 0) > maxSkills021
      )
        throw new AppError('skillCompatibility')
      Object.assign(a, stack.pop()!)
      a.rev++
    }
    if (r.op === 'review') {
      if (r.action !== 'dismiss') {
        stack.push(structuredClone({ policy: a.policy, usage: a.usage }))
        a.rev++
      }
      if (r.action === 'adopt') {
        a.policy.rules = a.policy.rules.filter((n) => n.id !== a.against?.[r.key])
        a.policy.rules.push({ ...a.pending.find((n) => n.id === r.key)!, since: Date.now() })
      }
      a.pending = a.pending.filter((n) => n.id !== r.key)
      if (r.action === 'approve') {
        const item = a.scan.candidates.find((c) => c.id === r.key)
        if (item) a.policy.checks.push(item)
        a.policy.automatic = a.policy.automatic.filter((c) => c.id !== r.key)
      }
      if (r.action === 'revoke') {
        a.policy.checks = a.policy.checks.filter((c) => c.id !== r.key)
        a.policy.rules = a.policy.rules.filter((n) => n.id !== r.key)
        a.policy.automatic = a.policy.automatic.filter((n) => n.id !== r.key)
      }
    }
    a.events.unshift({
      at: Date.now(),
      rev: a.rev,
      kind:
        r.op === 'grow'
          ? r.sessions || r.documents
            ? 'growOn'
            : 'growOff'
          : r.op === 'freehand'
            ? r.enabled
              ? 'freehandOn'
              : 'freehandOff'
            : r.op === 'messages'
              ? r.enabled
                ? 'messagesOn'
                : 'messagesOff'
              : r.op === 'onDemand'
                ? r.enabled
                  ? 'onDemandOn'
                  : 'onDemandOff'
                : r.op === 'serverUse'
                  ? r.used
                    ? 'serverUsed'
                    : 'serverUnused'
                  : r.op === 'skillUse'
                    ? r.used
                      ? 'skillsUsed'
                      : 'skillsUnused'
                    : r.op === 'review'
                      ? r.action
                      : r.op,
      detail:
        r.op === 'grow'
          ? r.sessions === undefined
            ? 'documents'
            : 'sessions'
          : r.op === 'useApp' || r.op === 'dropApp'
            ? r.app
            : r.op === 'instructions'
              ? r.text
                ? 'set'
                : 'cleared'
              : named,
    })
    // It decides what a page shows, and nothing that an agent knows.
    if (skills.length > maxSkills021 && (a.policy.skills?.length ?? 0) <= maxSkills021)
      a.settings.allowMoreSkills = false
    if (r.op === 'builds' || r.op === 'messageLimit') a.events.shift()
    undo.set(a.id, stack)
    a.canUndo = !!stack.length
    a.version++
  }
  for (const a of db.agents) {
    a.available = each(isInstalled)
    a.scan.candidates = structuredClone([...a.policy.automatic, ...a.policy.checks])
    sampleLearned(a)
    a.files = briefOf(a)
    const how = a.files.place === 'project' ? 'shared' : 'app'
    for (const c of clients) if (a.profiles[c].state === 'ready') a.profiles[c].how = how
  }
  return structuredClone(db)
}

/** Results of the sample tests arrive with the time. */
function catchUp(a: View) {
  const stack = undo.get(a.id) ?? []
  advance(a, () => stack.push(structuredClone({ policy: a.policy, usage: a.usage })))
  undo.set(a.id, stack)
  a.canUndo = !!stack.length
}
export function sampleHistory(id: string) {
  return [...new Set((undo.get(id) ?? []).map((s) => s.policy.instructions ?? '').reverse())]
}
export function sampleSync(id: string) {
  return alikeSample(structuredClone(db!.agents.find((a) => a.id === id)!))
}
const sampleOf = (id: string) => db!.agents.find((a) => a.id === id)!
export const sampleWritten = (id: string, act: Parameters<typeof writtenOf>[1]) =>
  writtenOf(sampleOf(id), act)
export const sampleFilePlan = (id: string, to: Parameters<typeof planOf>[1]) => planOf(sampleOf(id), to)
export const sampleFilesLook = (of: { id: string } | { root: string }) =>
  lookOf('id' in of ? sampleOf(of.id).root : of.root)
export const sampleFound = async () => foundIn(simulate({ op: 'list' }).agents)
export const sampleLook = (root: string) => lookIn(root, simulate({ op: 'list' }).agents)
export function sampleEvaluation(id: string) {
  return simulate({ op: 'list' }).agents.find((a) => a.id === id)?.evaluation ?? {}
}

/** The sample tests as work that runs, for the notifications. */
export function sampleTests(): Progress[] {
  return simulate({ op: 'list' }).agents.flatMap(({ id, evaluation }) =>
    Object.values(evaluation ?? {})
      .filter((run) => isRunning(run))
      .map(({ from, auto, since, items }) => ({
        key: id + from,
        op: opOf[from],
        run: openRuns().find((run) => run.op === opOf[from] && run.agent === id)?.id,
        id,
        auto,
        since,
        phase: 'testing',
        step: items.reduce((n, i) => n + i.step, 0),
        steps: items.reduce((n, i) => n + i.steps, 0),
        files: 0,
        of: 0,
        bytes: 0,
        total: 0,
        sessions: 0,
      })),
  )
}

/** The figures of the Costs screen for the sample agents. */
export function sampleUsage(live: boolean) {
  if (live) refreshUsage()
  return usageOf(simulate({ op: 'list' }))
}
