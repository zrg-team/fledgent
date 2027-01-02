import { clients, maxGuideText, type Client, type GuideFile } from '@fledgent/contracts'
import { Brain } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { CopyLine } from '../../components/CopyLine'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { clientsHere } from '../../lib/here'
import { sizeOf } from '../storage/model'
import { shortName, whyNot } from './model'

/** One file: who reads it, why another client does not, and what it says. */
export function GuideDetails({ ctx, f, audience }: { ctx: Ctx; f: GuideFile; audience?: Client[] }) {
  const { t, fmt } = useI18n()
  const link = /^https?:/.test(f.path)
  return (
    <>
      <div className="eyeline">{t(`guides.scope_${f.scope}`)}</div>
      <h2>{shortName(f, t)}</h2>
      <CopyLine text={f.path} copy={ctx.copy} />
      <ul className="guideReaders">
        {(audience ?? clientsHere(ctx.a, f.clients)).map((c) => {
          const reads = f.clients.includes(c)
          return (
            <li key={c} data-reads={reads}>
              <Logo index={clients.indexOf(c)} />
              <span>
                <b>{names[c]}</b>
                <small>
                  {!reads
                    ? whyNot(f, c, t)
                    : f.by
                      ? t('guides.imported', { file: f.by })
                      : t('guides.reads')}
                </small>
              </span>
            </li>
          )
        })}
      </ul>
      {f.kind === 'memory' && (
        <button className="btn" onClick={() => ctx.go('memory')}>
          <Brain />
          {t('guides.openMemory')}
        </button>
      )}
      {link ? (
        <small>{t('guides.address')}</small>
      ) : (
        <>
          <small>
            {[
              f.files && t('guides.files', { count: f.files }),
              sizeOf(fmt, f.size),
              f.text.length >= maxGuideText && t('guides.start'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
          <pre className="guideText">{f.text}</pre>
        </>
      )}
    </>
  )
}
