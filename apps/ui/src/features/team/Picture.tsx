import { memo, useMemo } from 'react'
import { useProjectIndex } from '../agents/AgentAvatars'
import { defaultIcon } from '../../components/Brand'
import { figure } from './figure'
import type { PictureProps } from './MemberIcon'
export const Picture = memo(
  function Picture({ member, project, size = 24, bust = size < 40 }: PictureProps) {
    const index = useProjectIndex(project.id)
    return useMemo(() => {
      const { box, under, eyes, front } = figure(member.look, project.icon ?? defaultIcon(index), bust)
      const draw = (paths: typeof under) =>
        paths.map(([fill, d]) => <path key={fill} fill={fill} d={d} />)
      return (
        <svg
          className={bust ? 'member bust agentSprite' : 'member whole agentSprite'}
          width={size}
          height={size}
          viewBox={box}
          shapeRendering="crispEdges"
          aria-hidden="true"
        >
          {draw(under)}
          <g className="spriteEyes">{draw(eyes)}</g>
          {draw(front)}
        </svg>
      )
    }, [index, member.look, project.icon, size, bust])
  },
  (a, b) =>
    a.member.look === b.member.look &&
    a.project.icon === b.project.icon &&
    a.project.id === b.project.id &&
    a.size === b.size &&
    a.bust === b.bust,
)
