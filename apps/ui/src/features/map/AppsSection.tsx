import { ArrowRight, Blocks, TriangleAlert } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { appName, isProblem, standing } from '../apps/model'
import { inLine, ResourceRows } from './ResourceRows'
import { Section } from './Section'
import type { SupplyProps } from './Supplies'

/** The apps that this agent was set up for, and whether all of their parts are in place. */
export function AppsSection({ ctx, open, toggle, port }: SupplyProps) {
  const { t } = useI18n()
  const { a, go } = ctx
  const apps = (a.policy.apps ?? []).map((use) => ({
    key: use.id,
    name: appName(use.id, t),
    problems: standing(a, use).filter(isProblem).length,
  }))
  const problems = apps.reduce((n, x) => n + x.problems, 0)
  return (
    <Section
      node="apps"
      icon={Blocks}
      title={t('apps.mapTitle')}
      count={apps.length}
      state={problems ? t('apps.problems', { count: problems }) : inLine(apps.map((x) => x.name))}
      asks={!!problems}
      open={open}
      toggle={toggle}
      port={port('apps', 'agent')}
    >
      <ResourceRows
        rows={apps.map((x) => ({
          ...x,
          note: x.problems > 0 && (
            <span data-asks title={t('apps.problems', { count: x.problems })}>
              <TriangleAlert />
              {x.problems}
            </span>
          ),
        }))}
        open={() => go('agentApps')}
      />
      <span className="nodeActions">
        <button className="btn small" onClick={() => go('agentApps')}>
          {t('apps.mapStart')}
          <ArrowRight />
        </button>
      </span>
    </Section>
  )
}
