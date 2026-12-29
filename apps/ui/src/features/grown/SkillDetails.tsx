import { Copy, FileText, MessagesSquare, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Lesson } from '../../components/Lesson'
import { useI18n } from '../../i18n/I18nProvider'
import { aboutOf } from '../../lib/skills'
import { AutoTag } from '../grow/AutoTag'
import { Evaluation } from './Evaluation'
import { originOf, type Grown } from './model'
import { RemoveGrown } from './RemoveGrown'
import { Source } from './Source'
import { Use } from './Use'

/** The whole story of one skill: its result, what it teaches, where it is from and who uses it. */
export function SkillDetails({ ctx, g, test }: { ctx: Ctx; g: Grown; test: (ids: string[]) => void }) {
  const { t } = useI18n()
  const { s, kit } = g
  const [removing, remove] = useState(false)
  return (
    <>
      <DetailsTitle
        kind={originOf(g, t)}
        mark={<span className="tile">{g.fromDocument ? <FileText /> : <MessagesSquare />}</span>}
      >
        {g.label} <AutoTag of={s} />
      </DetailsTitle>
      {s.description !== g.label && <p>{aboutOf(s.description, g.label)}</p>}
      <Evaluation ctx={ctx} g={g} test={kit && (() => test([kit.id]))} />
      <Lesson s={s} />
      <Source ctx={ctx} g={g} />
      <Use ctx={ctx} g={g} />
      <div className="grownActions">
        <button className="btn" onClick={() => ctx.copy(s.body)}>
          <Copy />
          {t('grown.copyText')}
        </button>
        <button className="btn" onClick={() => remove(true)}>
          <Trash2 />
          {t('grown.remove')}
        </button>
      </div>
      {removing && <RemoveGrown ctx={ctx} g={g} close={() => remove(false)} />}
    </>
  )
}
