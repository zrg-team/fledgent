import { memo, useCallback, useState } from 'react'
import type { Ctx } from '../../app/context'
import { FlowMap } from '../../components/flow/FlowMap'
import { useI18n } from '../../i18n/I18nProvider'
import { kitOf } from '../../lib/kit'
import { TestSkills } from '../skills/TestSkills'
import { AgentNode } from './AgentNode'
import { Details } from './Details'
import { DocumentNodes } from './DocumentNodes'
import { growingOf } from './growing'
import { grownOf, portOf, type Selection } from './model'
import { SessionNodes } from './SessionNodes'
import { SkillNodes } from './SkillNodes'
import { Totals } from './Totals'
import { useNearby } from './useNearby'
import { useNews } from './useNews'
import { useTests } from './useTests'
import { filesOf, filesRead, waysOf } from './ways'

/**
 * How your project learns: each skill with the source it is from, how far it has come, and who has it
 * in the end. Every wire goes from one source to one skill, and on to the project once it is added.
 */
export const Grown = memo(function Grown({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a } = ctx
  const all = grownOf(a, t),
    ways = waysOf(a, t),
    skills = growingOf(a, ways, t),
    files = filesOf(skills),
    tests = useTests(ctx),
    nearby = useNearby(ctx)
  const { moves, added } = useNews(skills)
  const focus = ways.find((w) => ctx.focusSkill && w.skill?.name === ctx.focusSkill)
  const [sel, open] = useState<Selection | undefined>(focus && { pane: 'skill', key: focus.key }),
    [testing, test] = useState<string[]>()
  const close = useCallback(() => open(undefined), [])
  const news = [ctx.firstRead, ...(nearby?.map((n) => n.path) ?? [])].join('\n')
  return (
    <FlowMap
      name="grownBoard"
      place={a.id + '/ways'}
      label={t('grown.region')}
      facts={<Totals ctx={ctx} all={all} files={filesRead(a, skills)} />}
      content={[a, news]}
      moves={moves}
      columns={(port) => [
        <>
          <SessionNodes ctx={ctx} skills={skills} port={port} open={open} />
          <DocumentNodes
            ctx={ctx}
            files={files}
            read={filesRead(a, skills)}
            nearby={nearby}
            empty={!skills.length}
            port={port}
            open={open}
          />
        </>,
        <SkillNodes ctx={ctx} skills={skills} tests={tests} port={port} open={open} />,
        <AgentNode ctx={ctx} all={all} skills={skills} fresh={added} port={port} test={test} />,
      ]}
      chosen={sel && portOf(sel)}
      details={
        sel && (
          <Details
            ctx={ctx}
            sel={sel}
            skills={skills}
            tests={tests}
            open={open}
            test={test}
            close={close}
          />
        )
      }
      dialogs={
        testing && <TestSkills ctx={ctx} kit={kitOf(a)} ids={testing} close={() => test(undefined)} />
      }
    />
  )
})
