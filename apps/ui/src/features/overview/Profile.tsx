import { ArrowUpRight, BookOpen, Copy, Undo2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { commandList } from '../map/graph'
import { Quick, Scroll } from './parts'

/** What every session is told about the project, above the button that asks for it. */
export function Profile({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a, send } = ctx
  const button = useRef<HTMLButtonElement>(null),
    [open, show] = useState(false)
  const name = t('common.profile'),
    page = t('overview.openPage', { page: t('app.page_library') })
  const text =
    a.guidance ??
    [
      a.policy.instructions,
      ...a.policy.rules.map((n) => '- ' + n.text),
      ...commandList(a).map((c) => '- ' + c.command),
    ]
      .filter(Boolean)
      .join('\n')
  return (
    <>
      <button
        ref={button}
        className="btn ghost"
        data-tip={name}
        data-when="icon"
        aria-label={name}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        <BookOpen />
        <span>{name}</span>
      </button>
      {open && (
        <Popover at={button} close={() => show(false)} label={name} name="whProfile">
          <h3>{t('common.profileVersion', { rev: a.rev })}</h3>
          <small>{t('guides.all')}</small>
          <Scroll>
            <p className="whText">{text || t('way.noneYet')}</p>
          </Scroll>
          <div className="whActs">
            <Quick icon={Copy} name={t('common.copy')} act={async () => ctx.copy(text)} />
            {a.canUndo && (
              <Quick
                icon={Undo2}
                name={t('way.undo')}
                tip={t('way.undoHint', { rev: a.rev })}
                act={() => send({ op: 'rollback' })}
              />
            )}
            <button type="button" className="btn ghost small" onClick={() => ctx.go('library')}>
              {page}
              <ArrowUpRight />
            </button>
          </div>
        </Popover>
      )}
    </>
  )
}
