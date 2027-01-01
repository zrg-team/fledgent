import { clients, usesFreehand, type Client } from '@fledgent/contracts'
import { FileCheck2, Terminal } from 'lucide-react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { installed } from '../../lib/agent'
import { names } from '../../lib/clients'
import { isHere } from '../../lib/here'
import { pointList } from './graph'
import { Node } from './nodes'
import { blue, mint } from '../../lib/palette'

export function Targets({ ctx, port }: { ctx: Ctx; port: Port }) {
  const { t } = useI18n()
  const { a, go } = ctx,
    live = installed(a)
  const works = (c: Client) => !a.available || (a.freehand?.ready && isHere(a, c))
  return (
    <>
      <Node
        id="profile"
        to="free"
        port={port}
        p={[966, 323]}
        c={mint}
        icon={<FileCheck2 />}
        text={t('common.profileVersion', { rev: a.rev })}
        detail={t('map.clientCount', { count: live.length })}
        act={() => go('library')}
      />
      {live.map((c, i) => (
        <Node
          key={c}
          id={'dest-' + c}
          port={port}
          p={pointList(live.length, 1184, 322, 168)[i]}
          c={blue}
          text={names[c]}
          icon={<Logo index={clients.indexOf(c)} />}
          act={() => ctx.run(ctx.a.id, c)}
          minor
        />
      ))}
      <Node
        id="free"
        to={live.map((c) => 'dest-' + c + (works(c) ? '' : '~')).join(' ')}
        port={port}
        p={[1076, 323]}
        c={mint}
        icon={<Terminal />}
        text="Freehand"
        detail={usesFreehand(a) ? 'Bash' : t('app.auto_off')}
        act={() => go('free')}
        minor
      />
    </>
  )
}
