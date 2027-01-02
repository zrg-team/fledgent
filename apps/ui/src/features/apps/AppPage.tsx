import type { App } from '@fledgent/contracts'
import { ArrowDown, ArrowLeft, Check, Hand, Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { AgentAvatar } from '../agents/AgentAvatars'
import { Chip } from '../../components/Chip'
import { useI18n } from '../../i18n/I18nProvider'
import { useMachine } from '../../lib/useMachine'
import { useAppClient } from './useAppClient'
import { Contents } from './Contents'
import { Cover } from './covers/Cover'
import { usersOf } from './model'
import { Tries } from './Request'
import { Running } from './Running'
import { SetUp } from './SetUp'
import { useChoice } from './useChoice'
import { useMotion } from './usePreview'
import { useSetUp } from './useSetUp'
import { useSkillInfo } from './useSkillInfo'

/** Everything about one app on the left, and on the right the way into a project. */
export function AppPage({
  ctx,
  app,
  openAgent,
}: {
  ctx: Ctx
  app: App
  openAgent: (id: string) => void
}) {
  const { t } = useI18n()
  const motion = useMotion()
  const [playing, play] = useState(motion.on),
    [task, write] = useState(ctx.appExample ?? '')
  const login = useAppClient(ctx, { app: app.id, example: task || undefined })
  const { machine, looking, look } = useMachine(),
    info = useSkillInfo(app.skills)
  const choice = useChoice(app, info),
    setUp = useSetUp(ctx, app, choice)
  const { agents } = ctx.db
  const users = usersOf(agents, app.id)
  const panel = useRef<HTMLElement>(null),
    title = useRef<HTMLHeadingElement>(null)
  // The card that was selected is gone. The keyboard goes on from here.
  useEffect(() => title.current?.focus({ preventScroll: true }), [])
  return (
    <div className="appPage">
      <div className="appMain">
        <nav className="bread">
          <button onClick={() => ctx.go('apps')}>
            <ArrowLeft />
            {t('apps.back')}
          </button>
          <button onClick={() => play(!playing)}>
            {playing ? <Pause /> : <Play />}
            {t(playing ? 'apps.pause' : 'apps.play')}
          </button>
        </nav>
        <div className="appHero">
          <i className="cover heroGlow" data-scene={app.id} aria-hidden="true" />
          <Cover id={app.id} playing={playing} large />
          {app.id === 'sprite-stack' && (
            <small className="heroHint">
              <Hand />
              {t('apps.turnHint')}
            </small>
          )}
        </div>
        <header className="appTitle">
          <h1 ref={title} tabIndex={-1}>
            {t(`appText.${app.id}_name`)}
          </h1>
          <Chip>{t(`apps.group_${app.group}`)}</Chip>
          <p>{t(`appText.${app.id}_about`)}</p>
          {/* In a narrow window the panel comes after everything else. */}
          {!setUp.run && (
            <button className="btn primary appJump" onClick={() => panel.current?.scrollIntoView()}>
              <ArrowDown />
              {t('apps.jump')}
            </button>
          )}
        </header>
        {users.length > 0 && (
          <div className="appUsers">
            <small>{t('apps.usedIn')}</small>
            {users.map((a) => (
              <button key={a.id} className="btn small" onClick={() => openAgent(a.id)}>
                <AgentAvatar id={a.id} />
                {a.name}
              </button>
            ))}
          </div>
        )}
        <section>
          <h2>{t('apps.youGet')}</h2>
          <ul className="checkList">
            {(['get1', 'get2', 'get3'] as const).map((part) => (
              <li key={part}>
                <Check />
                <span>{t(`appText.${app.id}_${part}`)}</span>
              </li>
            ))}
          </ul>
        </section>
        {/* After the setup the same examples stand next to the request. */}
        {!setUp.run?.done && (
          <section>
            <h2>{t('apps.tryTitle')}</h2>
            <p>{t('apps.tryHint')}</p>
            <Tries framed id={app.id} task={task} choose={(text) => write(text === task ? '' : text)} />
          </section>
        )}
        <Contents
          app={app}
          choice={choice}
          info={info}
          machine={machine}
          looking={looking}
          look={look}
          copy={ctx.copy}
        />
      </div>
      <section ref={panel} className="card appPanel" aria-label={t('apps.where')}>
        {setUp.run ? (
          <Running
            ctx={ctx}
            app={app}
            choice={choice}
            run={setUp.run}
            task={task}
            write={write}
            openAgent={openAgent}
            another={setUp.close}
          />
        ) : (
          <SetUp
            needsClient={login}
            ctx={ctx}
            app={app}
            choice={choice}
            info={info}
            machine={machine}
            problem={setUp.problem}
            start={setUp.start}
            openAgent={openAgent}
          />
        )}
      </section>
    </div>
  )
}
