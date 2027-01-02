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
import { useSteady } from '../../lib/useSteady'
import { projectHost, type AppSetup } from '../../services/host'
import { isSignedIn, machineInfo, signInLine, terminal } from '../../services/api'

/** What can be set up: each client with the accounts that work with it. */
const offered = every.flatMap((client) => {
  const get = getFacts[client]
  return get ? get.services.map((x) => ({ ...x, client, get, key: client + ':' + x.id })) : []
})
type Account = (typeof offered)[number]
const available = [...new Set(offered.map((x) => x.client))]
export function installers() {
  return projectHost ? [projectHost.setupClient] : available
}
/**
 * What goes on: the installer runs, the user signs in with a terminal of their own or with one on this
 * page, or the client is asked whether they are.
 */
type Step = 'connect' | 'install' | 'own' | 'signIn' | 'check'
/** Each time the program of the client starts, so it is not asked all the time. */
const again = 4000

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

/**
 * For the first client or a specific missing client. It shows the plans that people may have
 * already, and the page of each maker. Then the installer of the maker runs in a terminal that they see.
 * They sign in with a terminal of their own, so that it is plain that Fledgent has no part in it, or here.
 */
export function GetClient({
  only,
  returnTo,
  connected,
  offline,
  windows,
  copy,
  done,
  skip,
}: {
  only?: Client
  returnTo?: AppSetup
  connected?: boolean
  offline?: () => void
  windows: boolean
  copy: (text: string) => void
  /** It is installed, and somebody is signed in unless they want to do that later. */
  done: (client: Client) => void
  skip: () => void
}) {
  const { t, locale } = useI18n()
  const managed = projectHost?.clientSetup
  const supported = projectHost?.setupClient
  const Connection = managed?.Connection
  // On a project, returning from the browser must not pick up another installed client.
  const accounts = only ? offered.filter((x) => x.client === only) : offered
  const first =
    accounts.find((x) => x.client === supported) ?? accounts.find((x) => x.get.first) ?? accounts[0]!
  const [chosen, choose] = useState<Account>(first),
    [step, go] = useState<Step | undefined>(
      managed?.installed ? (connected ? 'connect' : 'install') : undefined,
    ),
    [shown, show] = useState<string>(),
    [line, write] = useState<string>(),
    [failed, fail] = useState<'install' | 'signIn'>(),
    [problem, say] = useState<Text>('')
  /** The terminal that runs now. Nobody would see it after this page, so it ends with it. */
  const open = useRef<string>(undefined),
    pending = useRef<AbortController>(undefined),
    alive = useRef(true)
  const drop = () => {
    pending.current?.abort()
    pending.current = undefined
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
    show(undefined)
    const attempt = new AbortController()
    pending.current = attempt
    try {
      const id = await terminal.get({ client, ...(next === 'signIn' && { service }) })
      // The page was left in the meantime.
      if (attempt.signal.aborted) return void terminal.close(id).catch(() => {})
      open.current = id
      show(id)
    } catch (e) {
      if (attempt.signal.aborted) return
      say(toText(e))
      fail(next)
    }
  }
  /** What the user does in a terminal of their own. Without its line they can still do it here. */
  async function outside({ client, id }: Account) {
    drop()
    show(undefined)
    fail(undefined)
    say('')
    go('own')
    try {
      const line = await signInLine(client, id)
      if (alive.current) write(line)
    } catch (e) {
      if (alive.current) say(toText(e))
    }
  }
  /** It is there already, because they have installed it in a terminal of their own. */
  async function take(found: Account) {
    choose(found)
    go('check')
    const signed = await isSignedIn(found.client).catch(() => false)
    if (!alive.current) return
    if (signed) done(found.client)
    else void outside(found)
  }
  const now = useSteady({
    take,
    signIn: () => run('signIn', chosen),
    async find() {
      const { clients } = await machineInfo()
      return [chosen, ...accounts].find((x) => clients[x.client])
    },
    signed: () => isSignedIn(chosen.client),
    done: () => done(chosen.client),
  })
  // Only the selection that restarted this workspace has already been confirmed.
  // A new setup always shows the connection step, even with a saved account.
  useEffect(() => {
    if (!managed || step !== 'connect') return
    let current = true
    const saved = !managed.usesAccount
      ? Promise.resolve(true)
      : returnTo && 'settings' in returnTo
        ? Promise.resolve(false)
        : now.signed().catch(() => false)
    void saved.then((signed) => {
      if (!current) return
      if (signed) now.done()
      else void now.signIn()
    })
    return () => {
      current = false
    }
  }, [step, managed, now, returnTo])
  useEffect(() => {
    if (managed || (step && step !== 'own')) return
    let gone = false,
      asks = false,
      missed = false,
      timer: ReturnType<typeof setTimeout> | undefined
    async function check() {
      clearTimeout(timer)
      if (gone) return
      // The answer on its way can be from before they came back.
      if (asks) return void (missed = true)
      asks = true
      missed = false
      try {
        if (!step) {
          const found = await now.find()
          if (found && !gone) void now.take(found)
        } else if (!document.hidden && (await now.signed()) && !gone) return now.done()
      } catch {
        // The next time can be better, and both ways to go on are still there.
      } finally {
        asks = false
      }
      if (missed) return void check()
      if (step && !gone) timer = setTimeout(check, again)
    }
    if (step) timer = setTimeout(check, again)
    // Whoever comes back from the terminal does not have to wait.
    const back = () => void check()
    window.addEventListener('focus', back)
    return () => {
      gone = true
      clearTimeout(timer)
      window.removeEventListener('focus', back)
    }
  }, [step])
  /** What a command says at its end can mean anything, so the computer and the client are asked. */
  async function ended(id: string, account: Account) {
    if (id !== open.current) return
    const { client } = account,
      was = step
    try {
      if (was === 'install' && !(await machineInfo()).clients[client]) return fail('install')
      go('check')
      const signed = await isSignedIn(client)
      if (signed && managed) await managed.sync()
      if (!alive.current || id !== open.current) return
      if (signed) return done(client)
      // Right after installing, this is simply what comes next.
      if (was === 'install') return void outside(account)
      go('signIn')
      fail('signIn')
    } catch (e) {
      if (!alive.current || id !== open.current) return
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
              <button
                disabled={!!managed && x.client !== supported}
                aria-pressed={chosen.key === x.key}
                onClick={() => choose(x)}
              >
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
                <small>
                  {managed && x.client !== supported
                    ? managed.desktopOnly(locale)
                    : ownText(t, x.client, `get_${x.id}`)}
                </small>
              </button>
              <Out to={x.get.page}>{new URL(x.get.page).host}</Out>
            </div>
          ))}
        </div>
        {!managed && (
          <div className="obRuns" key={chosen.key}>
            <p>
              {t('setup.getRuns', { client: names[chosen.client] })}{' '}
              {t(windows && chosen.get.bash ? 'setup.getRunsBash' : 'setup.getRunsSelf')}
              <Out to={chosen.get.site}>{t('setup.getDocs')}</Out>
            </p>
            <CopyLine text={chosen.get.install[windows ? 'windows' : 'unix']} copy={copy} />
          </div>
        )}
        <div className="obActs">
          <button className="btn ghost obLarge" onClick={skip}>
            {t(only || managed ? 'common.cancel' : 'setup.getSkip')}
          </button>
          <button
            className="btn primary obLarge"
            onClick={() => (managed ? go('install') : void run('install', chosen))}
          >
            {t('setup.getSetUp', { client: names[chosen.client] })}
            <ArrowRight />
          </button>
        </div>
      </div>
    )

  const { client } = chosen,
    installs = step === 'install',
    own = step === 'own'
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
            failed === 'install' || (managed && installs)
              ? 'setup.getInstall'
              : installs
                ? 'setup.getInstalling'
                : 'setup.getSigning',
            { client: names[client] },
          )}
        </h1>
        {failed !== 'install' && !(managed && installs) && (
          <p>
            {installs
              ? t('setup.getInstallingSub')
              : own
                ? t('setup.getOwnSub', { client: names[client] })
                : t('setup.getSigningSub')}
          </p>
        )}
      </header>
      <ol className="obGetSteps">
        {steps.map((x) => (
          <li
            key={x.text}
            data-s={x.done ? 'done' : x.now ? 'now' : undefined}
            aria-current={x.now ? 'step' : undefined}
          >
            {x.done ? (
              <Check />
            ) : x.now && !failed && !(managed && installs) ? (
              <LoaderCircle className="spin" />
            ) : (
              <i />
            )}
            {x.text}
          </li>
        ))}
      </ol>
      {Connection && installs && (
        <Connection
          returnTo={returnTo}
          connected={() => go('connect')}
          offline={offline}
          change={() => go(undefined)}
        />
      )}
      {own && line && (
        <div className="obRuns">
          <p>
            {t(windows ? 'setup.getOwnWindows' : 'setup.getOwnRun')}
            <Out to={chosen.get.site}>{t('setup.getDocs')}</Out>
          </p>
          <CopyLine text={line} copy={copy} />
        </div>
      )}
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
      {!(Connection && installs) && (
        <div className="obGetEnd" role="status">
          {failed || problem ? (
            <Notice kind="warn">
              {problem
                ? translateText(problem, t)
                : t(failed === 'install' ? 'setup.getNotInstalled' : 'setup.getNotSignedIn', {
                    client: names[client],
                  })}
            </Notice>
          ) : (
            (own || step === 'check' || step === 'connect') && (
              <p>{t(own ? 'setup.getWaiting' : 'setup.getChecking')}</p>
            )
          )}
        </div>
      )}
      {!(Connection && installs) && (
        <div className="obActs">
          {(failed || installs || (managed && step === 'signIn')) && (
            <button
              className="btn ghost obLarge"
              onClick={() => {
                drop()
                show(undefined)
                say('')
                go(managed ? 'install' : undefined)
                fail(undefined)
              }}
            >
              {t('setup.getChange')}
            </button>
          )}
          {!managed && !installs && (
            <button className="btn ghost obLarge" onClick={() => done(client)}>
              {t('setup.getLater')}
            </button>
          )}
          {own && (
            <button className="btn obLarge" onClick={() => void run('signIn', chosen)}>
              {t('setup.getHere')}
            </button>
          )}
          {!managed && step === 'signIn' && (
            <button className="btn ghost obLarge" onClick={() => void outside(chosen)}>
              {t('setup.getOwn')}
            </button>
          )}
          {failed && (
            <button className="btn primary obLarge" onClick={() => void run(failed, chosen)}>
              {t('setup.getAgain')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
