import { languages } from '@fledgent/i18n'
import type { Ctx } from '../../../app/context'
import { useI18n } from '../../../i18n/I18nProvider'
import { useChosen } from '../../grow/chosen'

/** Whether the memories of a project get better by themselves, and a way to change that. */
export function useAutoTidy({ a, remember, fail }: Ctx) {
  const { locale } = useI18n()
  // The answer waits until the first look begins, so the choice shows before that.
  const [chosen, choose] = useChosen(a.id + ' memories')
  async function set(on: boolean) {
    choose(on)
    await remember({
      op: 'memoryAuto',
      place: a.id,
      on,
      language: languages[locale].name,
    }).catch(fail)
    choose(undefined)
  }
  return { on: chosen ?? !!a.memoryAuto, set, busy: chosen !== undefined }
}
