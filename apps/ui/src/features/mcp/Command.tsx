import type { Ctx } from '../../app/context'
import { CopyLine } from '../../components/CopyLine'

/** A labelled line of text to copy. */
export function Command({ ctx, label, text }: { ctx: Ctx; label: string; text: string }) {
  return (
    <section>
      <h3>{label}</h3>
      <CopyLine text={text} copy={ctx.copy} />
    </section>
  )
}
