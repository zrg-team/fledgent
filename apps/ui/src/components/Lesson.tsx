import type { Skill } from '@fledgent/contracts'
import { More } from './More'
import { RuleText } from './RuleText'
import { useI18n } from '../i18n/I18nProvider'
import { learnedLines } from '../lib/skills'

/** What the agent reads, with the source line beside each rule that has one. */
export function Lesson({ s }: { s: Skill }) {
  const { t } = useI18n()
  const learned = learnedLines(s)
  const lines = (learned.length ? learned : s.body.split('\n')).filter((line) => line.trim())
  return (
    <section className="grownPart grownLesson">
      <h3>{t('grown.teaches')}</h3>
      <div className="lessonText">
        {lines.map((line, i) => {
          const heading = line.match(/^#+\s+(.+)/)?.[1]
          if (heading) return <h4 key={i}>{heading}</h4>
          const text = line.replace(/^[-*]\s+/, '')
          const from = s.proof?.refs?.find((r) => r.line === text)?.id.match(/^(.*)#L(\d+)$/)
          return (
            <p key={i}>
              <span>
                <RuleText text={text} />
              </span>
              {from && <em title={t('grown.fromLine', { line: from[2], file: from[1] })}>L{from[2]}</em>}
            </p>
          )
        })}
      </div>
      {!!learned.length && (
        <More title={t('grown.fullText')}>
          <pre className="codeText">{s.body}</pre>
        </More>
      )}
    </section>
  )
}
