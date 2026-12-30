import { usesFreehand, type Guides } from '@fledgent/contracts'
import {
  Blocks,
  Cable,
  Copy,
  FolderOpen,
  GraduationCap,
  Hand,
  PencilLine,
  Plus,
  RefreshCw,
  ScrollText,
  Sparkles,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { memo, type ReactNode } from 'react'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { byUse, folderSkills, kitOf, suggested } from '../../lib/kit'
import { preview } from '../../services/api'
import { appName, isProblem, repair, standing } from '../apps/model'
import { countTools } from '../freehand/counts'
import { shortName } from '../guides/model'
import type { Shared } from './Board'
import { AppRows, CliRows, FreehandBody, GuideRows, KitRows, PlaceRows, ServerRows } from './Given'
import { to } from './shown'
import { connected, inLine, supplies, type Supply } from './model'
import { Quick, Row, Warn } from './parts'

const icons: Record<Supply, LucideIcon> = {
  instructions: ScrollText,
  mcp: Cable,
  kit: GraduationCap,
  apps: Blocks,
  cli: Wrench,
  free: Hand,
  workspace: FolderOpen,
}
const titles = {
  instructions: 'guides.title',
  mcp: 'map.servers',
  kit: 'map.kitTitle',
  apps: 'app.page_agentApps',
  cli: 'map.cliTools',
  free: 'app.page_free',
  workspace: 'map.folder',
} as const satisfies Record<Supply, string>
const inside = {
  instructions: GuideRows,
  mcp: ServerRows,
  kit: KitRows,
  apps: AppRows,
  cli: CliRows,
  free: FreehandBody,
  workspace: PlaceRows,
}

type Says = {
  /** What it is, in a few names. */
  text: string
  /** What is wrong with it. It stands there instead. */
  warn?: ReactNode
  count?: string
  /** What most people want to do with it. */
  quick?: ReactNode
  /** Nothing of this kind is there, so its wire is only planned. */
  none?: boolean
}

/** What the project was given. Each kind is a node of its own and leads into the project. */
export const Supplies = memo(function Supplies(shared: Shared & { guides?: Guides }) {
  const { t, fmt } = useI18n()
  const { ctx, whole, alone, drift, guides, folds, port, reveal } = shared
  const { a, send } = ctx
  const kit = kitOf(a),
    skills = folderSkills(kit).sort(byUse),
    waste = suggested(kit).length
  const routes = a.freehand?.routes ?? [],
    servers = routes.filter((r) => r.enabled),
    commands = a.freehand?.commands ?? []
  const apps = a.policy.apps ?? [],
    broken = apps.filter((use) => standing(a, use).some(isProblem))
  const files = guides?.files ?? [],
    own = a.policy.instructions ? [t('overview.yourOwn')] : []
  const branches = whole.branches?.map((x) => x.branch).filter((x) => !!x) as string[] | undefined
  const free = usesFreehand(a),
    { after, before } = countTools(a, ctx.client)
  const some = (n: number) => (n ? fmt.number(n) : undefined)
  /** The list of what is not the same is in the node of the clients. */
  const showDrift = () => reveal(['alike'], 'dest-' + connected(a).at(-1))
  const says: Record<Supply, Says> = {
    instructions: {
      text: inLine([...own, ...files.map((f) => shortName(f, t))], 2) || t('guides.ownEmpty'),
      count: some(own.length + files.length),
      none: !own.length && !files.length,
      warn: drift.instructions > 0 && (
        <Warn
          text={t('overview.drift', { count: drift.instructions })}
          tip={t('overview.driftAbout')}
          act={showDrift}
        />
      ),
      // With the rule on, only what it may not decide is left.
      quick:
        drift.instructions > 0 && !alone.on.sync ? (
          <Quick
            icon={RefreshCw}
            as="asks"
            name={t('overview.syncNow')}
            tip={t('overview.syncAbout')}
            act={() => alone.choose('sync', true)}
          />
        ) : (
          <Quick
            icon={PencilLine}
            name={t('memory.edit')}
            tip={t('overview.editOwn')}
            act={() => folds.show(['instructions', 'in-own'])}
          />
        ),
    },
    mcp: {
      text: inLine(servers.map((r) => r.name)) || t('map.chooseServers'),
      count: some(servers.length),
      none: !servers.length,
      quick: (
        <Quick
          icon={Plus}
          name={t('way.add')}
          tip={t('map.chooseServers')}
          act={() => folds.show(['mcp', 'in-servers'])}
        />
      ),
    },
    kit: {
      text: inLine(skills.map((s) => s.name)) || t('map.kitFind'),
      count: some(skills.length),
      none: !skills.length,
      quick: waste > 0 && (
        <Quick
          icon={Sparkles}
          as="asks"
          name={t('skills.clean', { count: waste })}
          tip={t('map.cleanUp', { count: waste })}
          act={() => folds.show(['kit', 'in-clean'])}
        />
      ),
    },
    apps: {
      text: inLine(apps.map((x) => appName(x.id, t))),
      count: some(apps.length),
      quick: broken.length > 0 && (
        <Quick
          icon={Wrench}
          as="asks"
          name={t('overview.fix')}
          tip={t('apps.fix')}
          disabled={ctx.working}
          act={async () => {
            for (const use of broken) if (await ctx.setUp(repair(a, use))) return false
            return true
          }}
        />
      ),
    },
    cli: {
      text: inLine(commands, 4) || t('map.viewPathTools'),
      none: !commands.length,
      quick: commands.length > 0 && (
        <Quick
          icon={Copy}
          name={t('overview.copyAll')}
          plain
          act={async () => ctx.copy(commands.join('\n'))}
        />
      ),
    },
    free: {
      text: free ? t('overview.freehand', { after, before }) : t('app.auto_off'),
      none: !free,
      quick: (
        <Toggle
          label={t('overview.freehandUse')}
          on={free}
          flip={() => void send({ op: 'freehand', enabled: !free })}
        />
      ),
    },
    workspace: {
      text: inLine(branches ?? [], 2) || a.root.split(/[\\/]/).findLast(Boolean)!,
      quick: (
        <>
          <Quick icon={Copy} name={t('overview.copyPath')} plain act={async () => ctx.copy(a.root)} />
          <Quick
            icon={FolderOpen}
            name={t('map.openFolder')}
            tip={a.root}
            act={() =>
              preview.show(a.id, '', 'folder').catch((e) => {
                ctx.fail(e)
                return false
              })
            }
          />
        </>
      ),
    },
  }
  return supplies
    .filter((id) => id !== 'apps' || apps.length > 0)
    .map((id) => {
      const Icon = icons[id],
        Inside = inside[id],
        { text, warn, count, quick, none } = says[id],
        isOpen = folds.isOpen(id)
      return (
        <div
          key={id}
          className="node whGiven"
          data-move={'tool-' + id}
          {...port('tool-' + id, to('agent', !none))}
        >
          <Row id={id} folds={folds} label={t(titles[id])} name="whTool">
            <Icon />
            <b>{t(titles[id])}</b>
            {warn || <small className="cut whSays">{!isOpen && text}</small>}
            {count && <em>{count}</em>}
            {quick}
          </Row>
          {isOpen && <Inside {...shared} />}
        </div>
      )
    })
})
