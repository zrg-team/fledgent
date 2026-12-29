import { clients, maxGuideText, type GuideFile } from '@fledgent/contracts'
import { Brain } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { CopyLine } from '../../components/CopyLine'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { onComputer } from '../../lib/agent'
import { names } from '../../lib/clients'
import { sizeOf } from '../storage/model'
import { shortName, whyNot } from './model'

/** One file: who reads it, why another client does not, and what it says. */
export function GuideDetails({ ctx, f }: { ctx: Ctx; f: GuideFile }) {
  const { t, fmt } = useI18n()
  const here = onComputer(ctx.a),
    link = /^https?:/.test(f.path)
  return (
    <>
      <div className="eyeline">{t(`guides.scope_${f.scope}`)}</div>
      <h2>{shortName(f, t)}</h2>
      <CopyLine text={f.path} copy={ctx.copy} />
      <ul className="guideReaders">
        {clients
          .filter((c) => f.clients.includes(c) || here.includes(c))
          .map((c) => {
            const reads = f.clients.includes(c)
            return (
              <li key={c} data-reads={reads}>
                <Logo index={clients.indexOf(c)} />
                <span>
                  <b>{names[c]}</b>
                  <small>
                    {!reads
                      ? t(whyNot(f, c))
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
