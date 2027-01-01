import { clients as every, type Client } from '@fledgent/contracts'
import { getFacts } from '@fledgent/contracts/get'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { ArrowRight, Check, ExternalLink, LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CopyLine } from '../../components/CopyLine'
import { Notice } from '../../components/Notice'
import { Terminal } from '../../components/Terminal'
import { useI18n } from '../../i18n/I18nProvider'
import { names, ownText } from '../../lib/clients'
import { isSignedIn, machineInfo, terminal } from '../../services/api'

/** What can be set up: each client with the accounts that work with it. */
const accounts = every.flatMap((client) => {
  const get = getFacts[client]
  return get ? get.services.map((x) => ({ ...x, client, get, key: client + ':' + x.id })) : []
})
type Account = (typeof accounts)[number]
const first = accounts.find((x) => x.get.first) ?? accounts[0]!
/** What goes on: the installer runs, the user signs in, or the client is asked whether they are. */
type Step = 'install' | 'signIn' | 'check'

/**
 * For a computer without any client. It shows the clients that people know, the plans that they may
 * have already, and the page of each maker. Then the installer of the maker runs in a terminal that they see, and after it the
 * client's own way to sign in.
 */
const Mark = ({ paths }: { paths: readonly string[] }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true">
    {paths.map((d) => (
      <path key={d} d={d} />
    ))}
  </svg>
)
/** A page of the maker. It opens in the browser, so its address is there to see. */
const Out = ({ to, children }: { to: string; children: string }) => (
  <a className="link" href={to} target="_blank" rel="noreferrer" data-tip={to}>
    {children}
    <ExternalLink />
  </a>
)

export function GetClient({
  windows,
  copy,
  done,
  skip,
}: {
  windows: boolean
  copy: (text: string) => void
  /** It is installed, and somebody is signed in unless they want to do that later. */
  done: (client: Client) => void
  skip: () => void
}) {
  const { t } = useI18n()
  const [chosen, choose] = useState<Account>(first),
    [step, go] = useState<Step>(),
    [shown, show] = useState<string>(),
    [failed, fail] = useState<'install' | 'signIn'>(),
    [problem, say] = useState<Text>('')
  /** The terminal that runs now. Nobody would see it after this page, so it ends with it. */
  const open = useRef<string>(undefined),
    alive = useRef(true)
  const drop = () => {
    const id = open.current
    open.current = undefined
    if (id) void terminal.close(id).catch(() => {})
  }
  useEffect(() => {
    // React calls this twice while developing.
    alive.current = true
    return () => {
      alive.current = false
      drop()
    }
  }, [])

  async function run(next: 'install' | 'signIn', account: Account) {
    const { client, id: service } = account
    fail(undefined)
    say('')
    go(next)
    drop()
    try {
      const id = await terminal.get({ client, ...(next === 'signIn' && { service }) })
      // The page was left in the meantime.
      if (!alive.current) return void terminal.close(id).catch(() => {})
      open.current = id
      show(id)
    } catch (e) {
      say(toText(e))
      fail(next)
    }
  }
  /** What a command says at its end can mean anything, so the computer and the client are asked. */
  async function ended(id: string, account: Account) {
    if (id !== open.current) return
    const { client } = account,
      was = step
    try {
      if (was === 'install' && !(await machineInfo()).clients[client]) return fail('install')
      go('check')
      const signed = await isSignedIn(client)
      if (!alive.current || id !== open.current) return
      if (signed) return done(client)
      // Right after installing, this is simply what comes next.
      if (was === 'install') return void run('signIn', account)
      go('signIn')
      fail('signIn')
    } catch (e) {
      if (!alive.current) return
      say(toText(e))
      go(was)
      fail(was === 'install' ? 'install' : 'signIn')
    }
  }

  if (!step)
    return (
      <div className="obOpen obGet" data-page="get">
        <header className="obHead">
          <h1>{t('setup.getTitle')}</h1>
          <p>{t('setup.getSub')}</p>
        </header>
        <ul className="obPromises">
          {(['getNoCost', 'getNoKey', 'getOwnLogin'] as const).map((x) => (
            <li key={x}>
              <Check />
              {t(`setup.${x}`)}
            </li>
          ))}
        </ul>
        <div className="obTools" role="group" aria-label={t('setup.getTitle')}>
          {accounts.map((x) => (
            <div key={x.key} data-client={x.client}>
              <button aria-pressed={chosen.key === x.key} onClick={() => choose(x)}>
                <i>
                  <Mark paths={x.get.mark} />
                </i>
                <b>{names[x.client]}</b>
                <span>
                  {x.marks.map((paths) => (
                    <Mark key={paths[0]} paths={paths} />
                  ))}
                  {x.name ? t('setup.getPlan', { service: x.name }) : t('setup.getMany')}
                </span>
                <small>{ownText(t, x.client, `get_${x.id}`)}</small>
              </button>
              <Out to={x.get.page}>{new URL(x.get.page).host}</Out>
            </div>
          ))}
        </div>
        <div className="obRuns" key={chosen.key}>
          <p>
            {t('setup.getRuns', { client: names[chosen.client] })}
            <Out to={chosen.get.site}>{t('setup.getDocs')}</Out>
          </p>
          <CopyLine text={chosen.get.install[windows ? 'windows' : 'unix']} copy={copy} />
        </div>
        <div className="obActs">
          <button className="btn ghost obLarge" onClick={skip}>
            {t('setup.getSkip')}
          </button>
          <button className="btn primary obLarge" onClick={() => void run('install', chosen)}>
            {t('setup.getSetUp', { client: names[chosen.client] })}
            <ArrowRight />
          </button>
        </div>
      </div>
    )

  const { client } = chosen,
    installs = step === 'install'
  const steps = [
    { text: t('setup.getInstall', { client: names[client] }), done: !installs, now: installs },
    {
      text: chosen.name ? t('setup.getSignIn', { service: chosen.name }) : t('setup.getSignInAny'),
      now: !installs,
    },
  ]
  return (
    <div className="obOpen obGet" data-page="get" data-works>
      <header className="obHead">
        <h1>
          {t(
            failed === 'install'
              ? 'setup.getInstall'
              : installs
                ? 'setup.getInstalling'
                : 'setup.getSigning',
            { client: names[client] },
          )}
        </h1>
        {failed !== 'install' && <p>{t(installs ? 'setup.getInstallingSub' : 'setup.getSigningSub')}</p>}
      </header>
      <ol className="obGetSteps">
        {steps.map((x) => (
          <li
            key={x.text}
            data-s={x.done ? 'done' : x.now ? 'now' : undefined}
            aria-current={x.now ? 'step' : undefined}
          >
            {x.done ? <Check /> : x.now && !failed ? <LoaderCircle className="spin" /> : <i />}
            {x.text}
          </li>
        ))}
      </ol>
      {shown && (
        <Terminal
          key={shown}
          id={shown}
          client={client}
          label={steps[installs ? 0 : 1]!.text}
          active
          ended={() => void ended(shown, chosen)}
        />
      )}
      <div className="obGetEnd" role="status">
        {failed ? (
          <Notice kind="warn">
            {problem
              ? translateText(problem, t)
              : t(failed === 'install' ? 'setup.getNotInstalled' : 'setup.getNotSignedIn', {
                  client: names[client],
                })}
          </Notice>
        ) : (
          step === 'check' && <p>{t('setup.getChecking')}</p>
        )}
      </div>
      <div className="obActs">
        {(failed || installs) && (
          <button
            className="btn ghost obLarge"
            onClick={() => {
              drop()
              show(undefined)
              go(undefined)
              fail(undefined)
            }}
          >
            {t('setup.getChange')}
          </button>
        )}
        {!installs && (
          <button className="btn ghost obLarge" onClick={() => done(client)}>
            {t('setup.getLater')}
          </button>
        )}
        {failed && (
          <button className="btn primary obLarge" onClick={() => void run(failed, chosen)}>
            {t('setup.getAgain')}
          </button>
        )}
      </div>
    </div>
  )
}
