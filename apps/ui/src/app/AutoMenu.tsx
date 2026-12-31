import { ownDraftTests, ownTestLimit } from '@fledgent/contracts'
import { ChevronDown, Sprout } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Popover } from '../components/Popover'
import { Toggle } from '../components/Toggle'
import { countOn, useFeatures } from '../features/features/useFeatures'
import { AutoState } from '../features/grow/AutoState'
import { useChosen } from '../features/grow/chosen'
import { useGrow } from '../features/grow/useGrow'
import { TidyState } from '../features/memory/tidy/TidyState'
import { useAutoTidy } from '../features/memory/tidy/useAutoTidy'
import { wantTidy } from '../features/memory/tidy/useTidy'
import { useSharing } from '../features/memory/useSharing'
import { RuleSelect } from '../features/sync/RuleSelect'
import { useAutoSync } from '../features/sync/useAutoSync'
import { useI18n } from '../i18n/I18nProvider'
import { connected, learnState } from '../lib/agent'
import type { Ctx } from './context'

/**
 * Turns on or off what an agent does by itself, what its new sessions get, and its optional features,
 * from every page of it.
 */
export function AutoMenu({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a, send, go } = ctx
  const [open, show] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const [pendingProfiles, chooseProfiles] = useChosen(a.id + ' profiles')
  const autoProfiles = pendingProfiles ?? !!a.settings.autoProfiles
  async function toggleProfiles() {
    chooseProfiles(!autoProfiles)
    try {
      await send({ op: 'autoProfiles', enabled: !autoProfiles })
    } finally {
      chooseProfiles(undefined)
    }
  }
  // Turning one on also learns at once. They live here, so that shows while the list is closed.
  const sessions = useGrow(ctx, 'sessions'),
    documents = useGrow(ctx, 'documents'),
    memories = useAutoTidy(ctx),
    sharing = useSharing(ctx),
    sync = useAutoSync(ctx),
    features = useFeatures(ctx)
  const starting = [sessions, documents].some((x) => x.on && x.busy),
    grow = { sessions: sessions.on, documents: documents.on }
  const learns = learnState({ grow, awake: a.awake || starting }),
    // The memories need no background process, so nothing waits for one.
    state = learns === 'off' && memories.on ? 'on' : learns
  const label = t('app.autoLearn') + ' · ' + t(`app.auto_${state}`)
  function showTidy() {
    show(false)
    go('memory')
    wantTidy()
  }
  return (
    <>
      <button
        ref={button}
        className="btn autoButton"
        data-state={state}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        data-tip={label}
        onClick={() => show(!open)}
      >
        <Sprout />
        <span>{t('app.autoLearn')}</span>
        <em>{t(`app.auto_${state}`)}</em>
        <ChevronDown />
      </button>
      {open && (
        <Popover
          at={button}
          close={() => show(false)}
          label={t('app.autoTitle')}
          align="right"
          name="autoPanel"
        >
          <h3>{t('grow.title')}</h3>
          <Choice
            title={t('grow.sessions')}
            on={sessions.on}
            busy={sessions.busy}
            flip={() => void sessions.set(!sessions.on)}
          >
            {sessions.on ? (
              <AutoState ctx={ctx} from="sessions" />
            ) : (
              <small>{t('app.autoSessions', { count: ownTestLimit })}</small>
            )}
          </Choice>
          <Choice
            title={t('grow.documents')}
            on={documents.on}
            busy={documents.busy}
            flip={() => void documents.set(!documents.on)}
          >
            {documents.on ? (
              <AutoState ctx={ctx} from="documents" />
            ) : (
              <small>{t('app.autoDocuments', { count: ownDraftTests })}</small>
            )}
          </Choice>
          <h3>{t('tidy.auto')}</h3>
          <Choice
            title={t('tidy.autoWhat')}
            on={memories.on}
            busy={memories.busy}
            flip={() => void memories.set(!memories.on)}
          >
            {memories.on ? (
              <TidyState id={a.id} open={showTidy} />
            ) : (
              <small>{t('app.autoMemories')}</small>
            )}
          </Choice>
          <h3>{t('app.newSessions')}</h3>
          <Choice
            title={t('app.autoProfiles')}
            on={autoProfiles}
            busy={pendingProfiles !== undefined}
            flip={() => void toggleProfiles()}
          >
            <small>{t('app.autoProfilesHint')}</small>
          </Choice>
          <Choice
            title={t('memory.share')}
            on={sharing.on}
            busy={sharing.busy}
            flip={() => void sharing.set(!sharing.on)}
          >
            <small>{t(sharing.on ? 'memory.shareOn' : 'memory.shareOff')}</small>
          </Choice>
          <Choice
            title={t('sync.auto')}
            on={sync.on}
            busy={sync.busy}
            flip={() => void sync.set(!sync.on)}
          >
            <small>{t(sync.on ? 'sync.autoOn' : 'sync.autoOff')}</small>
            {sync.on && (
              <RuleSelect
                rule={sync.rule}
                own={connected(a)}
                disabled={sync.busy}
                choose={(rule) => void sync.set(true, rule)}
              />
            )}
          </Choice>
          <details className="autoMore">
            <summary>
              {t('app.page_features')}
              <small>{t('features.count', countOn(features))}</small>
              <ChevronDown size={15} />
            </summary>
            {features.map(({ id, name, brief, on, busy, problem, set }) => (
              <Choice
                key={id}
                title={name}
                on={!!on}
                busy={busy || (on === undefined && !problem)}
                flip={() => set(!on)}
              >
                <small data-asks={!!problem || undefined}>{problem || brief}</small>
              </Choice>
            ))}
          </details>
        </Popover>
      )}
    </>
  )
}

function Choice({
  title,
  on,
  busy,
  flip,
  children,
}: {
  title: string
  on: boolean
  busy?: boolean
  flip: () => void
  children: ReactNode
}) {
  const { t } = useI18n()
  return (
    <div className="autoChoice" title={busy ? t('app.busy') : undefined}>
      <div>
        <b>{title}</b>
        {children}
      </div>
      <Toggle label={title} on={on} disabled={busy} flip={flip} />
    </div>
  )
}
