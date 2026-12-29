import type { DetailsProps } from '../Details'
import type { Session } from '../model'
import { FileList } from './FileList'
import { OfSession } from './parts'

/** All files that a session has changed. */
export function FilesPane({ s, open }: DetailsProps & { s: Session }) {
  return (
    <>
      <OfSession s={s} open={open} />
      <FileList s={s} open={open} />
    </>
  )
}
