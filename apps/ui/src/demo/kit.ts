import {
  clients,
  removable,
  type Client,
  type Grade,
  type InstalledSkill,
  type Kit,
  type Request,
  type SkillAdvice,
  type View,
} from '@fledgent/contracts'
import { sampleChecks, sampleDetail } from './market'

type Ask = Extract<
  Request,
  {
    op: 'checkSkills' | 'testSkills' | 'removeSkills' | 'restoreSkill' | 'keepSkill' | 'installSkill'
  }
>
type Row = [
  name: string,
  about: string,
  grade: Grade,
  advice: SkillAdvice,
  scope: 'repo' | 'user',
  tokens: number,
  uses: Partial<Record<Client, number>>,
]
const hour = 3600000
const rows: Row[] = [
  ['component-guide', 'Components', 'A', 'keep', 'repo', 64, { claude: 9, codex: 3 }],
  ['browser-testing', 'Browser', 'A', 'keep', 'repo', 81, { claude: 6 }],
  ['commit-messages', 'Commits', 'B', 'keep', 'user', 42, { claude: 4, codex: 2, opencode: 1 }],
  ['legacy-release', 'Legacy', 'B', 'unused', 'repo', 112, {}],
  ['chart-colors', 'Charts', 'B', 'stale', 'repo', 96, { opencode: 1 }],
  ['write-better', 'Better', 'D', 'weak', 'user', 158, { codex: 1 }],
]
const ids = new Map<string, string>()
/** The shape of a real id, so the contract accepts it. */
function idOf(name: string) {
  if (!ids.has(name)) ids.set(name, (ids.size + 1).toString(16).padStart(16, '0'))
  return ids.get(name)!
}
const removed = new Map<string, InstalledSkill>()
const scores: Record<Grade, number> = { A: 96, B: 84, C: 71, D: 58, F: 40 }
const folders = (scope: 'repo' | 'user', name: string) => [
  (scope === 'user' ? '~/' : '') + '.claude/skills/' + name,
  (scope === 'user' ? '~/' : '') + '.agents/skills/' + name,
]

export function sampleKit(now: number): Kit {
  return {
    at: now - 3 * hour,
    days: 90,
    removed: [],
    skills: rows.map(([name, about, grade, advice, scope, tokens, uses], i): InstalledSkill => {
      const here = Object.values(uses).reduce((n, x) => n + x, 0)
      const old = advice === 'stale' ? 70 * 24 : 5 + i * 22
      return {
        id: idOf(name),
        name,
        description: `{{demo.skill${about}}}`,
        scope,
        clients: [...clients],
        places: folders(scope, name),
        linked: false,
        tokens,
        body: 800 + i * 310,
        lines: 60 + i * 21,
        files: 1 + (i % 3),
        scripts: i % 3 === 1 ? 1 : 0,
        installed: now - 80 * 24 * hour,
        manual: false,
        plain: true,
        checks: sampleChecks(grade, 800 + i * 310),
        score: scores[grade],
        grade,
        use: {
          here,
          all: here + (scope === 'user' ? 5 : 0),
          last: here ? now - old * hour : 0,
          seen: 0,
          clients: uses,
        },
        advice,
        kept: false,
      }
    }),
  }
}

/** Keeps the list of installed skills in step with the ones the sample agent learned. */
export function sampleLearned(a: View) {
  if (!a.kit) return
  const old = a.kit.skills
  const learned = (a.policy.skills ?? []).map((s): InstalledSkill => {
    const known = old.find((x) => x.scope === 'learned' && x.name === s.name)
    const run = a.evaluation?.documents,
      item = run?.items.find((i) => i.name === s.name && ['added', 'kept'].includes(i.state))
    const tested = item && {
      at: run!.ended ?? run!.pulse,
      client: run!.client,
      tasks: 3,
      with: item.after!,
      without: item.before!,
      trigger: 1,
    }
    if (known) return tested ? { ...known, test: tested } : known
    const body = Math.round(s.body.length / 4),
      tidy = s.origin === 'sleep' || s.source_trajectories.length > 2
    return {
      id: idOf('learned ' + s.name),
      name: s.name,
      description: s.description,
      scope: 'learned',
      clients: [...clients],
      places: [],
      linked: false,
      tokens: 12,
      body,
      lines: s.body.split('\n').length,
      files: 1,
      scripts: 0,
      installed: s.proof?.appliedAt ?? 0,
      manual: false,
      plain: true,
      checks: sampleChecks(tidy ? 'A' : 'B', body).filter((c) => c.id !== 'about'),
      score: scores[tidy ? 'A' : 'B'],
      grade: tidy ? 'A' : 'B',
      // A result from sessions counts as a test without tasks.
      ...(s.baseline != null &&
        s.candidate != null && {
          test: {
            at: s.proof?.appliedAt ?? 0,
            tasks: 0,
            with: s.candidate,
            without: s.baseline,
          },
        }),
      ...(s.name === 'doc-mobile-f85d172a9' && {
        test: {
          at: a.scan.at,
          client: 'claude',
          tasks: 3,
          with: 0.89,
          without: 0.56,
          trigger: 1,
        },
      }),
      ...(tested && { test: tested }),
      advice: 'keep',
      kept: false,
    }
  })
  a.kit.skills = [...old.filter((x) => x.scope !== 'learned'), ...learned]
}

/** The skill requests on sample data. Nothing is downloaded, tested or removed. */
export function simulateKit(a: View, r: Ask) {
  const kit = (a.kit ??= { at: 0, days: 0, skills: [], removed: [] })
  if (r.op === 'checkSkills') Object.assign(kit, { at: Date.now(), days: kit.days || 90 })
  if (r.op === 'keepSkill')
    for (const s of kit.skills.filter((s) => s.id === r.skill)) {
      s.kept = r.keep
      s.advice = r.keep
        ? 'keep'
        : (rows.find(([name]) => name === s.name)?.[3] ?? (s.use?.here ? 'keep' : 'new'))
    }
  if (r.op === 'testSkills')
    for (const s of kit.skills.filter((s) => r.ids.includes(s.id))) {
      const helps = !removable.includes(s.advice) || s.advice === 'stale'
      const result = helps ? { with: 0.92, without: 0.58 } : { with: 0.5, without: 0.5 }
      s.test = { at: Date.now(), client: r.client, tasks: 3, trigger: 0.83, ...result }
    }
  if (r.op === 'removeSkills') {
    for (const s of kit.skills.filter((s) => r.ids.includes(s.id) && s.scope !== 'learned')) {
      removed.set(s.id, s)
      const { id, name, places } = s
      kit.removed.unshift({ id, name, places, scope: s.scope as 'repo' | 'user', at: Date.now() })
    }
    kit.skills = kit.skills.filter((s) => !r.ids.includes(s.id))
  }
  if (r.op === 'restoreSkill') {
    const back = removed.get(r.removed)
    if (back) kit.skills.push(back)
    kit.removed = kit.removed.filter((x) => x.id !== r.removed)
  }
  if (r.op === 'installSkill') {
    const d = sampleDetail(r.from)
    kit.skills.push({
      id: idOf(d.name),
      name: d.name,
      description: d.description,
      scope: r.scope,
      clients: r.clients,
      places: folders(r.scope, d.name).slice(0, r.clients.length),
      linked: false,
      tokens: d.tokens,
      body: d.body,
      lines: 80,
      files: d.files,
      scripts: d.scripts,
      installed: Date.now(),
      manual: false,
      plain: true,
      checks: d.checks,
      score: d.score,
      grade: d.grade,
      use: { here: 0, all: 0, last: 0, seen: 0, clients: {} },
      origin: { registry: d.registry, id: d.id, at: Date.now() },
      advice: 'new',
      kept: false,
    })
  }
}
