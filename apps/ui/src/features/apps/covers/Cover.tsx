import type { AppId } from '@fledgent/contracts'
import type { ComponentType } from 'react'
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

/** The scene of each app. Its background is in covers.css under the id of the app. */
const scenes: Record<AppId, ComponentType<CoverProps>> = {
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

export function Cover({ id, playing = false, large }: { id: AppId } & Partial<CoverProps>) {
  const Scene = scenes[id]
  // A card that stops goes back to its best moment. The large one stays where it was paused.
  const moment = large || playing ? 'moving' : 'still'
  return (
    <span className="cover" data-scene={id} data-playing={playing} aria-hidden={!large || undefined}>
      <Scene key={moment} playing={playing} large={large} />
    </span>
  )
}
