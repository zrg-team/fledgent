import type { FoundFile, MatchedFolder, Hit, StoredSession } from '@fledgent/contracts'
import type { AppCtx } from '../../app/context'
import type { useController } from '../../app/useController'
import { want } from '../../lib/wanted'
import { keyOf } from '../terminals/model'
import { nameOfSource } from '../terminals/source'

type App = ReturnType<typeof useController>

/** Shows a file of a project, and with `line` the place in it. */
export function openFile(app: App, { project, path, kind }: FoundFile | MatchedFolder, line?: number) {
  app.openAgent(project, 'files')
  want('file', { project, path: kind === 'folder' ? path + '/' : path, line })
}

/**
 * Shows a session wherever it is now, and with `hit` what was said there. Without words to look for,
 * only the place is shown and no search.
 */
export function openSession({ ctx }: { ctx: AppCtx }, s: StoredSession, text = '', hit?: Hit) {
  const { terminals, outside } = ctx,
    all = terminals.list.filter((x) => x.client === s.client && x.resume === s.key),
    // One that goes on comes before the one that it has ended as.
    here = (all.find((x) => !x.ended) ?? all[0])?.id,
    other = outside.list.find((x) => keyOf(x) === keyOf(s)),
    runs = here ?? s.runs?.terminal
  if (runs) ctx.openTerminal(runs)
  else if (other) ctx.lookAt(other)
  else ctx.openStored(s, s.agent)
  if (hit) want('said', { of: nameOfSource(s), text, hit, ...(!text && { jumpOnly: true }) })
}
