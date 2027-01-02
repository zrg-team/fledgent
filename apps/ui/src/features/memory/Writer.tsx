import { clients } from '@fledgent/contracts'
import { UserRound } from 'lucide-react'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { you, type Writer } from './model'

/** What a client or the user is called where it says who wrote something. */
export function useWriterName() {
  const { t } = useI18n()
  return (of: Writer) => (of === you ? t('memory.you') : names[of])
}
export const WriterMark = ({ of }: { of: Writer }) =>
  of === you ? <UserRound /> : <Logo index={clients.indexOf(of)} />

/** Who wrote a memory, at the end of its row. */
export function WrittenBy({ of }: { of: Writer }) {
  const { t } = useI18n(),
    name = `${t('memory.writtenBy')}: ${useWriterName()(of)}`
  return (
    <span className="memKnown" role="img" aria-label={name} data-tip={name}>
      <i data-client={of}>
        <WriterMark of={of} />
      </i>
    </span>
  )
}
