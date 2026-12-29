import type { Ctx } from '../../app/context'
import { Fact } from '../../components/PageBar'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { countTools } from './counts'

/** The point of the page in one line: this many tools become that many. */
export function Totals({ ctx }: { ctx: Ctx }) {
  const { t, fmt } = useI18n()
  const { before, after, unknown, builtin, mcp } = countTools(ctx.a, ctx.client)
  return (
    <>
      <Fact>
        {t('freehand.becomes', { before: fmt.number(before) + (unknown.length ? '+' : ''), after })}
      </Fact>
      <Fact>{t('freehand.beforeParts', { builtin, client: names[ctx.client], mcp })}</Fact>
    </>
  )
}
