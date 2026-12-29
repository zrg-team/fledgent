import type { SkillCheck } from '@fledgent/contracts'
import { CheckList, worstFirst } from '../../components/shelf/CheckList'
import { useI18n } from '../../i18n/I18nProvider'
import { checkText } from '../../lib/kit'

/** What the checks found, with the problems first. */
export function Checks({ checks }: { checks: SkillCheck[] }) {
  const { t, fmt } = useI18n()
  const items = checks.map((c) => ({
    id: c.id,
    state: c.state,
    meaning: t(`skills.state_${c.state}`),
    title: t(`skills.check_${c.id}`),
    text: checkText(t, fmt, c),
  }))
  return <CheckList items={worstFirst(items)} />
}
