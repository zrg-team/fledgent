import type { AppId } from '@fledgent/contracts'
import { memo, type ComponentType } from 'react'
import { AuditCover } from './AuditCover'
import { ChartCover } from './ChartCover'
import { CityCover } from './CityCover'
import { CutCover } from './CutCover'
import { DriveCover } from './DriveCover'
import { ExtensionCover } from './ExtensionCover'
import { FieldCover } from './FieldCover'
import { FlowCover } from './FlowCover'
import { GameCover } from './GameCover'
import { HouseCover } from './HouseCover'
import { IconsCover } from './IconsCover'
import { KnotCover } from './KnotCover'
import { LaunchCover } from './LaunchCover'
import { LessonCover } from './LessonCover'
import { MathCover } from './MathCover'
import { ModelCover } from './ModelCover'
import { NotesCover } from './NotesCover'
import { PadsCover } from './PadsCover'
import { PageCover } from './PageCover'
import { PixelCover } from './PixelCover'
import { PlugCover } from './PlugCover'
import { PosterCover } from './PosterCover'
import { ReadCover } from './ReadCover'
import { ResumeCover } from './ResumeCover'
import { RollCover } from './RollCover'
import { SheetCover } from './SheetCover'
import { SlidesCover } from './SlidesCover'
import { SolidCover } from './SolidCover'
import { SourcesCover } from './SourcesCover'
import { StackCover } from './StackCover'
import { StoryCover } from './StoryCover'
import { SwipeCover } from './SwipeCover'
import { ToolCover } from './ToolCover'
import type { CoverProps } from './types'
import { VideoCover } from './VideoCover'

import { playCovers } from './PlayCovers'
import { videoCovers } from './VideoCovers'
import { modelCovers } from './ModelCovers'
import { designCovers } from './DesignCovers'
import { audioCovers } from './AudioCovers'
import { paperCovers } from './PaperCovers'
import { softwareCovers } from './SoftwareCovers'

/** The scene of each app. Its background is in covers.css under the id of the app. */
const single = {
  ...playCovers,
  ...videoCovers,
  ...modelCovers,
  ...designCovers,
  ...audioCovers,
  ...paperCovers,
  ...softwareCovers,
  'sprite-stack': StackCover,
  'browser-game': GameCover,
  'game-3d': DriveCover,
  'pixel-art': PixelCover,
  'short-video': VideoCover,
  'launch-film': LaunchCover,
  'story-film': StoryCover,
  'explainer-video': MathCover,
  'edit-recording': CutCover,
  'scene-3d': KnotCover,
  'model-3d': ModelCover,
  'house-3d': HouseCover,
  'city-3d': CityCover,
  'print-3d': SolidCover,
  logo: IconsCover,
  'landing-page': PageCover,
  carousel: SwipeCover,
  poster: PosterCover,
  'generative-art': FieldCover,
  music: RollCover,
  'sound-effects': PadsCover,
  audiobook: ReadCover,
  slides: SlidesCover,
  'data-report': ChartCover,
  research: SourcesCover,
  diagram: FlowCover,
  spreadsheet: SheetCover,
  course: LessonCover,
  resume: ResumeCover,
  'knowledge-base': NotesCover,
  'small-tool': ToolCover,
  'chrome-extension': ExtensionCover,
  'website-audit': AuditCover,
  'mcp-server': PlugCover,
}

// A setup previews the work that goes into it. Only the front card plays.
function bundle(left: keyof typeof single, right: keyof typeof single, front: keyof typeof single) {
  return function SetupCover({ playing }: CoverProps) {
    return (
      <span className="setupCover">
        <Cover id={left} />
        <Cover id={right} />
        <Cover id={front} playing={playing} />
      </span>
    )
  }
}

const scenes: Record<AppId, ComponentType<CoverProps>> = {
  ...single,
  'animated-series': bundle('short-video', 'music', 'story-film'),
  'game-demo': bundle('pixel-art', 'sound-effects', 'browser-game'),
  'steam-page': bundle('landing-page', 'poster', 'launch-film'),
  'dual-lesson': bundle('research', 'course', 'audiobook'),
  'meeting-followup': bundle('edit-recording', 'knowledge-base', 'spreadsheet'),
  'monthly-review': bundle('spreadsheet', 'slides', 'data-report'),
  'product-launch': bundle('launch-film', 'landing-page', 'scene-3d'),
  'social-cut': bundle('edit-recording', 'carousel', 'short-video'),
  'classroom-model': bundle('poster', 'print-3d', 'city-3d'),
  'job-portfolio': bundle('resume', 'website-audit', 'landing-page'),
  'team-onboarding': bundle('diagram', 'knowledge-base', 'course'),
  'shop-launch': bundle('landing-page', 'poster', 'logo'),
}

export const Cover = memo(function Cover({
  id,
  playing = false,
  large,
  mounted = true,
}: { id: AppId; mounted?: boolean } & Partial<CoverProps>) {
  const Scene = scenes[id]
  return (
    <span className="cover" data-scene={id} data-playing={playing} aria-hidden={!large || undefined}>
      {mounted && <Scene playing={playing} large={large} />}
    </span>
  )
})
