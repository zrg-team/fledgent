import type { AgentTerminal } from '@fledgent/contracts'
import { ArrowUpRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { Terminal } from '../../components/Terminal'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { SessionTalk } from '../running/details/SessionTalk'
import { Doing } from '../terminals/Doing'
import { Mark } from '../terminals/Mark'
import { MemberMark } from '../terminals/MemberMark'
import { leavesTalk, moodOf, nameOf } from '../terminals/model'
import { sourceOfRun } from '../terminals/source'
import { TeamApprovals } from './TeamApprovals'
import { PeerMessages } from './PeerMessages'

/** Watch the existing session while the chat stays open. Closing the panel only detaches the view. */
export function ChatSession({
  ctx,
  id,
  close,
  openInSessions,
}: {
  ctx: Ctx
  id: string
  close: () => void
  openInSessions?: () => void
}) {
  const { t } = useI18n()
  const { watch, list, find } = ctx.terminals
  const x = list.find((item) => item.id === id) ?? find(id)
  useEffect(() => {
    watch(id)
    return () => watch(undefined)
  }, [id, watch])
  return (
    <DetailsPanel of={id} name="rnPane rnFills chatSessionPanel" close={close}>
      {x && x.agent === ctx.a.id ? (
        <SessionView ctx={ctx} x={x} openInSessions={openInSessions} />
      ) : (
        <p role="status" className="rnNoText">
          {t('questions.missing')}
        </p>
      )}
    </DetailsPanel>
  )
}

function SessionView({
  ctx,
  x,
  openInSessions,
}: {
  ctx: Ctx
  x: AgentTerminal
  openInSessions?: () => void
}) {
  const { t } = useI18n()
  const [empty, setEmpty] = useState(false)
  const mood = moodOf(x)
  const title = x.memberName || nameOf(x)
  const saved = x.resume ? { client: x.client, key: x.resume } : undefined
  return (
    <>
      <header className="rnHead">
        <div className="rnHeadTop">
          <Mark x={x} mood={mood}>
            <MemberMark session={x} icon={ctx.a.icon} />
          </Mark>
          <div>
            <h2>{title}</h2>
            <small>
              {names[x.client]} · <Doing x={x} mood={mood} />
            </small>
          </div>
        </div>
      </header>
      {x.member && !x.ended && <TeamApprovals project={x.agent} member={x.member} />}
      {x.member && <PeerMessages key={x.id} session={x} />}
      {!x.run && !leavesTalk(x, empty) ? (
        <Terminal
          id={x.id}
          client={x.client}
          label={title}
          active
          ended={(empty) => {
            setEmpty(empty)
            void ctx.terminals.refresh()
          }}
        />
      ) : x.run || saved ? (
        <SessionTalk
          from={x.run ? sourceOfRun(x.run) : saved}
          ended={!!x.ended}
          works={mood === 'working' ? x.look?.since || x.since : undefined}
        />
      ) : (
        <p className="rnNoText">{t('questions.missing')}</p>
      )}
      {openInSessions && (
        <footer className="rnSessionActions">
          <button className="btn primary" onClick={openInSessions}>
            {t('running.openInSessions')}
            <ArrowUpRight />
          </button>
        </footer>
      )}
    </>
  )
}
