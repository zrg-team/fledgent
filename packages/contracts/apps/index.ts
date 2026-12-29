import { audiobook } from './audiobook'
import { browserGame } from './browser-game'
import { carousel } from './carousel'
import { chromeExtension } from './chrome-extension'
import { city3d } from './city-3d'
import { course } from './course'
import { dataReport } from './data-report'
import { diagram } from './diagram'
import { editRecording } from './edit-recording'
import { explainerVideo } from './explainer-video'
import { game3d } from './game-3d'
import { generativeArt } from './generative-art'
import { house3d } from './house-3d'
import { knowledgeBase } from './knowledge-base'
import { landingPage } from './landing-page'
import { launchFilm } from './launch-film'
import { logo } from './logo'
import { mcpServer } from './mcp-server'
import { model3d } from './model-3d'
import { music } from './music'
import { pixelArt } from './pixel-art'
import { poster } from './poster'
import { print3d } from './print-3d'
import { research } from './research'
import { resume } from './resume'
import { scene3d } from './scene-3d'
import { shortVideo } from './short-video'
import { slides } from './slides'
import { smallTool } from './small-tool'
import { soundEffects } from './sound-effects'
import { spreadsheet } from './spreadsheet'
import { spriteStack } from './sprite-stack'
import { storyFilm } from './story-film'
import { websiteAudit } from './website-audit'
import type { App } from './types'
export * from './types'

/** The order is the order on the page. Each app has a file of its own. */
export const appIds = [
  'sprite-stack',
  'browser-game',
  'game-3d',
  'pixel-art',
  'short-video',
  'launch-film',
  'story-film',
  'explainer-video',
  'edit-recording',
  'scene-3d',
  'model-3d',
  'house-3d',
  'city-3d',
  'print-3d',
  'logo',
  'landing-page',
  'carousel',
  'poster',
  'generative-art',
  'music',
  'sound-effects',
  'audiobook',
  'slides',
  'data-report',
  'research',
  'diagram',
  'spreadsheet',
  'course',
  'resume',
  'knowledge-base',
  'small-tool',
  'chrome-extension',
  'website-audit',
  'mcp-server',
] as const
export type AppId = (typeof appIds)[number]
const all: Record<AppId, App> = {
  'sprite-stack': spriteStack,
  'browser-game': browserGame,
  'game-3d': game3d,
  'pixel-art': pixelArt,
  'short-video': shortVideo,
  'launch-film': launchFilm,
  'story-film': storyFilm,
  'explainer-video': explainerVideo,
  'edit-recording': editRecording,
  'scene-3d': scene3d,
  'model-3d': model3d,
  'house-3d': house3d,
  'city-3d': city3d,
  'print-3d': print3d,
  logo,
  'landing-page': landingPage,
  carousel,
  poster,
  'generative-art': generativeArt,
  music,
  'sound-effects': soundEffects,
  audiobook,
  slides,
  'data-report': dataReport,
  research,
  diagram,
  spreadsheet,
  course,
  resume,
  'knowledge-base': knowledgeBase,
  'small-tool': smallTool,
  'chrome-extension': chromeExtension,
  'website-audit': websiteAudit,
  'mcp-server': mcpServer,
}
export const apps: App[] = appIds.map((id) => all[id])
export const appOf = (id: string): App | undefined => apps.find((a) => a.id === id)
