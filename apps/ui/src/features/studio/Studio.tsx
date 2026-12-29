import type { Ctx } from '../../app/context'
import { Draft } from './Draft'
import { Start } from './Start'

/** Creates a skill from past sessions. Documents have their own page. */
export function Studio({ ctx }: { ctx: Ctx }) {
  const { trial } = ctx.a
  return trial ? <Draft ctx={ctx} trial={trial} /> : <Start ctx={ctx} />
}
