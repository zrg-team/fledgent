import type { MarketDetail } from '@fledgent/contracts'
import { ExternalLink } from 'lucide-react'
import type { ReactNode } from 'react'
import { Facts } from '../../components/details/Facts'
import { More } from '../../components/More'
import { CheckList } from '../../components/shelf/CheckList'
import { useI18n } from '../../i18n/I18nProvider'
import { Checks } from './Checks'

/** What is known about a skill from its files and from scanners. */
export function SkillFacts({ d, children }: { d: MarketDetail; children?: ReactNode }) {
  const { t, fmt } = useI18n()
  return (
    <>
      <p>{d.description}</p>
      {d.link && (
        <a className="link" href={d.link} target="_blank" rel="noreferrer">
          {t('skills.openSource')} <ExternalLink />
        </a>
      )}
      <Facts
        rows={[
          [t('skills.everySession'), t('skills.costValue', { count: d.tokens })],
          [t('skills.readCost'), t('skills.costValue', { count: d.body })],
          [t('skills.license'), d.license ?? t('skills.licenseNone')],
          [t('skills.stars'), d.stars !== undefined && fmt.compact(d.stars)],
          [t('skills.updated'), d.pushed && fmt.day(d.pushed.slice(0, 10))],
        ]}
      />
      {children}
      <section>
        <h3>{t('skills.checksTitle')}</h3>
        <Checks checks={d.checks} />
      </section>
      {!!d.audits.length && (
        <section>
          <h3>{t('skills.auditsTitle')}</h3>
          <small>{t('skills.auditsNote')}</small>
          <CheckList
            items={d.audits.map((x) => ({
              id: x.provider,
              state: x.status,
              meaning: t(`skills.audit_${x.status}`),
              title: x.provider,
              text: x.summary || t(`skills.audit_${x.status}`),
            }))}
          />
        </section>
      )}
      <More title={t('skills.instructions')} open={d.risky}>
        <pre className="codeText">{d.text}</pre>
      </More>
      <More
        title={
          t('skills.filesCount', { count: d.files }) +
          ' · ' +
          t('skills.scriptsCount', { count: d.scripts })
        }
      >
        <ul className="rowList">
          {d.list.map((f) => (
            <li className="row" key={f.path}>
              <span>{f.path}</span>
              {f.script && <small data-tone="warn">{t('skills.isScript')}</small>}
              <small>{fmt.kilobytes(f.size)}</small>
            </li>
          ))}
        </ul>
      </More>
    </>
  )
}
