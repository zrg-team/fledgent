import type { Ctx } from '../../app/context'
import { Fact } from '../../components/PageBar'
import { useI18n } from '../../i18n/I18nProvider'
import { total } from '../../lib/agent'
import { better, type Grown } from './model'

/** The point of the page in one line: this much context became that many skills. */
export function Totals({ ctx, all, files }: { ctx: Ctx; all: Grown[]; files: number }) {
  const { t } = useI18n()
  const tested = all.filter((g) => g.scores.length).length
  return (
    <>
      {ctx.firstRead ? (
        // Before the first look the number is unknown, which is not the same as 0.
        <span>{t('common.reading')}</span>
      ) : (
        <Fact>
          {t('grown.fromSources', {
            sessions: t('common.sessions', { count: total(ctx.a) }),
            files: t('documents.files', { count: files }),
          })}
        </Fact>
      )}
      {!!all.length && <Fact>{t('grown.testedOf', { count: tested, total: all.length })}</Fact>}
      {!!tested && <Fact>{t('grown.helpCount', { count: all.filter(better).length })}</Fact>}
    </>
  )
}
