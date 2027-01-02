import type { AgentTerminal, ElsewhereSession } from '@fledgent/contracts'
import { ChevronDown, ChevronRight, Maximize2, MessageCircleQuestion } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { running } from '../../services/api'
import { AnswerForm } from '../running/asks/AskForm'
import { askName, lineOf } from '../running/asks/model'
import { answered, useSent } from '../running/asks/sent'

/** Keep the terminal mounted when a question arrives, folds away or changes. */
export function SessionDialogue({
  ctx,
  x,
  hidden,
  enlarge,
  children,
}: {
  ctx: Ctx
  x: AgentTerminal | ElsewhereSession
  hidden?: boolean
  /** In the grid the question opens its session at full size. */
  enlarge?: () => void
  children: ReactNode
}) {
  const { t } = useI18n()
  const [folded, fold] = useState<string>()
  const sent = useSent()
  const terminal = 'id' in x ? x : undefined
  const asks = !terminal?.ended && x.look?.asks
  const shown = asks && asks.questions.length && !sent.has(asks.id) ? asks : undefined
  const open = !enlarge && !!shown && folded !== shown.id
  const Action = enlarge ? Maximize2 : open ? ChevronDown : ChevronRight
  return (
    <div className="tmDialogue" data-open={open} hidden={hidden}>
      {children}
      {shown && (
        <section className="tmAsk">
          <button
            type="button"
            className="tmAskToggle"
            aria-expanded={enlarge ? undefined : open}
            data-tip={enlarge ? t('terminals.enlarge') : undefined}
            onClick={enlarge ?? (() => fold(open ? shown.id : undefined))}
          >
            <MessageCircleQuestion />
            <span className="cut">
              {open ? t(askName(shown), { client: names[x.client] }) : lineOf(shown)}
            </span>
            <Action />
          </button>
          {open && (
            <AnswerForm
              key={shown.id}
              asks={shown}
              terminal={!!terminal}
              answer={
                terminal
                  ? (answers) => running.answer(terminal.agent, terminal.id, shown.id, answers)
                  : undefined
              }
              done={(id) => {
                answered(id)
                void ctx.terminals.refresh()
              }}
              fail={ctx.fail}
            />
          )}
        </section>
      )}
    </div>
  )
}
