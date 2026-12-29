import type { Translator } from '@fledgent/i18n'
import { fileOf } from './files'
import { titleOf, type Session, type Sign } from './model'

/** What needs a look, in one sentence. */
export function signText(sign: Sign, t: Translator) {
  if (sign.kind === 'loop') return t('running.sign_loop', { count: sign.count, what: sign.what })
  if (sign.kind === 'clash') return t('running.sign_clash', { file: fileOf(sign.what) })
  return t('running.sign_full', { percent: Math.round(sign.share * 100) })
}
/** What to call another session. It is known by its key, and can have ended meanwhile. */
export function nameIn(sessions: Session[], key: string, t: Translator) {
  const other = sessions.find((s) => s.key === key)
  return (other && titleOf(other)) ?? t('running.anotherSession')
}
