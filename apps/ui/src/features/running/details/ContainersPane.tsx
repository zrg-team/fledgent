import type { LiveContainer, LiveContainers } from '@fledgent/contracts'
import { Container } from 'lucide-react'
import { useI18n } from '../../../i18n/I18nProvider'
import { ContainerActs } from '../ContainerActs'
import { inOrder, loadOfAll, moodOf, nameOf, stacksOf, stateOf } from '../containers'
import { runs } from '../runs'
import { Elapsed } from '../Elapsed'
import type { Open } from '../nodes'
import { SiteLink } from '../SiteLink'
import { Part } from './parts'

/** All containers of the project, those of one Compose project together. */
export function ContainersPane({ seen, open }: { seen: LiveContainers; open: Open }) {
  const { t, fmt } = useI18n()
  const list = inOrder(seen)
  const all = loadOfAll(seen)
  const stacks = stacksOf(list)
  return (
    <>
      <div className="eyeline">{t('containers.running', { count: list.filter(runs).length })}</div>
      <h2>{t('containers.count', { count: list.length })}</h2>
      <p>{t('containers.body')}</p>
      {all.count > 0 && (
        <p className="rnNoText">
          {t('running.loadShort', { cpu: fmt.percent(all.cpu / 100), memory: fmt.bytes(all.memory) })}
        </p>
      )}
      {stacks.map(([stack, list]) => (
        <Part
          key={stack ?? ''}
          name={stack ?? t(stacks.length > 1 ? 'containers.single' : 'containers.title')}
        >
          <ul className="rowList">
            {list.map((c) => (
              <Row key={c.id} c={c} at={seen.at} open={open} />
            ))}
          </ul>
        </Part>
      ))}
    </>
  )
}

function Row({ c, at, open }: { c: LiveContainer; at: number; open: Open }) {
  const { t, fmt } = useI18n()
  const on = runs(c)
  const site = on && c.ports.find((p) => p.page)
  return (
    <li className="row openRow rnContainer" data-mood={moodOf(c, at)}>
      <span className="tile">
        <Container />
      </span>
      <button className="rowOpen" title={c.name} onClick={() => open({ pane: 'container', id: c.id })}>
        <b className="cut">{nameOf(c)}</b>
        <small>
          <em>{stateOf(c, t)}</em> · <Elapsed since={c.since} />
          {c.load && ' · ' + fmt.bytes(c.load.memory).replace(' ', '\u00a0')}
          {on && c.ports.length > 0 && ' · :' + c.ports.map((p) => p.port).join(', :')}
        </small>
      </button>
      {site && <SiteLink port={site.port} small />}
      <ContainerActs c={c} />
    </li>
  )
}
