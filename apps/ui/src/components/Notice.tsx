import { Info } from 'lucide-react'
import type { ReactNode } from 'react'

export function Notice({ children, kind = '' }: { children: ReactNode; kind?: string }) {
  return (
    <div className={'notice ' + kind}>
      <Info size={17} />
      <div>{children}</div>
    </div>
  )
}
