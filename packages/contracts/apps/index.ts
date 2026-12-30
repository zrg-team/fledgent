import { setups } from './setups'
import { adaptiveMusic } from './adaptive-music'
import { agentEvals } from './agent-evals'
import { arPreview } from './ar-preview'
import { assetBudget } from './asset-budget'
import { audioDescription } from './audio-description'
import { audiobook } from './audiobook'
import { automation } from './automation'
import { barcodeLabels } from './barcode-labels'
import { branchingDialogue } from './branching-dialogue'
import { browserGame } from './browser-game'
import { carousel } from './carousel'
import { characterRig } from './character-rig'
import { chromeExtension } from './chrome-extension'
import { citationCheck } from './citation-check'
import { city3d } from './city-3d'
import { comicPages } from './comic-pages'
import { course } from './course'
import { dataImport } from './data-import'
import { dataReport } from './data-report'
import { designTokens } from './design-tokens'
import { desktopApp } from './desktop-app'
import { diagram } from './diagram'
import { documentDiff } from './document-diff'
import { ebook } from './ebook'
import { editRecording } from './edit-recording'
import { explainerVideo } from './explainer-video'
import { fillableForms } from './fillable-forms'
import { folderCleanup } from './folder-cleanup'
import { game3d } from './game-3d'
import { gameBalance } from './game-balance'
import { gameLocalization } from './game-localization'
import { generativeArt } from './generative-art'
import { godotProject } from './godot-project'
import { house3d } from './house-3d'
import { knowledgeBase } from './knowledge-base'
import { landingPage } from './landing-page'
import { launchFilm } from './launch-film'
import { levelMaps } from './level-maps'
import { lipSync } from './lip-sync'
import { localExtraction } from './local-extraction'
import { logo } from './logo'
import { mailMerge } from './mail-merge'
import { mcpServer } from './mcp-server'
import { mobileApp } from './mobile-app'
import { model3d } from './model-3d'
import { multicam } from './multicam'
import { music } from './music'
import { photoScan } from './photo-scan'
import { pixelArt } from './pixel-art'
import { playtestInbox } from './playtest-inbox'
import { podcastMaster } from './podcast-master'
import { poster } from './poster'
import { practiceTracks } from './practice-tracks'
import { print3d } from './print-3d'
import { productPhotos } from './product-photos'
import { releaseNotes } from './release-notes'
import { research } from './research'
import { resume } from './resume'
import { scene3d } from './scene-3d'
import { searchableScans } from './searchable-scans'
import { shortVideo } from './short-video'
import { slides } from './slides'
import { smallTool } from './small-tool'
import { soundEffects } from './sound-effects'
import { soundLibrary } from './sound-library'
import { spreadsheet } from './spreadsheet'
import { spriteStack } from './sprite-stack'
import { storeScreenshots } from './store-screenshots'
import { storyFilm } from './story-film'
import { storyboards } from './storyboards'
import { streamOverlays } from './stream-overlays'
import { terrain } from './terrain'
import { vectorTrace } from './vector-trace'
import { videoDubbing } from './video-dubbing'
import { walkthrough } from './walkthrough'
import { websiteAudit } from './website-audit'
import type { App } from './types'
export * from './types'

/** The order is the order on the page. */
export const appIds = [
  'sprite-stack',
  'browser-game',
  'game-3d',
  'pixel-art',
  'playtest-inbox',
  'game-localization',
  'game-balance',
  'godot-project',
  'level-maps',
  'branching-dialogue',
  'short-video',
  'launch-film',
  'story-film',
  'explainer-video',
  'edit-recording',
  'storyboards',
  'video-dubbing',
  'multicam',
  'stream-overlays',
  'audio-description',
  'walkthrough',
  'scene-3d',
  'model-3d',
  'house-3d',
  'city-3d',
  'print-3d',
  'photo-scan',
  'character-rig',
  'terrain',
  'ar-preview',
  'asset-budget',
  'logo',
  'landing-page',
  'carousel',
  'poster',
  'generative-art',
  'product-photos',
  'design-tokens',
  'store-screenshots',
  'barcode-labels',
  'vector-trace',
  'comic-pages',
  'music',
  'sound-effects',
  'audiobook',
  'podcast-master',
  'adaptive-music',
  'lip-sync',
  'sound-library',
  'practice-tracks',
  'slides',
  'data-report',
  'research',
  'diagram',
  'spreadsheet',
  'course',
  'resume',
  'knowledge-base',
  'searchable-scans',
  'fillable-forms',
  'document-diff',
  'ebook',
  'mail-merge',
  'citation-check',
  'small-tool',
  'chrome-extension',
  'website-audit',
  'mcp-server',
  'folder-cleanup',
  'release-notes',
  'mobile-app',
  'desktop-app',
  'automation',
  'agent-evals',
  'local-extraction',
  'data-import',
  'animated-series',
  'game-demo',
  'steam-page',
  'dual-lesson',
  'meeting-followup',
  'monthly-review',
  'product-launch',
  'social-cut',
  'classroom-model',
  'job-portfolio',
  'team-onboarding',
  'shop-launch',
] as const
export type AppId = (typeof appIds)[number]
const all: Record<AppId, App> = {
  'sprite-stack': spriteStack,
  'browser-game': browserGame,
  'game-3d': game3d,
  'pixel-art': pixelArt,
  'playtest-inbox': playtestInbox,
  'game-localization': gameLocalization,
  'game-balance': gameBalance,
  'godot-project': godotProject,
  'level-maps': levelMaps,
  'branching-dialogue': branchingDialogue,
  'short-video': shortVideo,
  'launch-film': launchFilm,
  'story-film': storyFilm,
  'explainer-video': explainerVideo,
  'edit-recording': editRecording,
  storyboards: storyboards,
  'video-dubbing': videoDubbing,
  multicam: multicam,
  'stream-overlays': streamOverlays,
  'audio-description': audioDescription,
  walkthrough: walkthrough,
  'scene-3d': scene3d,
  'model-3d': model3d,
  'house-3d': house3d,
  'city-3d': city3d,
  'print-3d': print3d,
  'photo-scan': photoScan,
  'character-rig': characterRig,
  terrain: terrain,
  'ar-preview': arPreview,
  'asset-budget': assetBudget,
  logo: logo,
  'landing-page': landingPage,
  carousel: carousel,
  poster: poster,
  'generative-art': generativeArt,
  'product-photos': productPhotos,
  'design-tokens': designTokens,
  'store-screenshots': storeScreenshots,
  'barcode-labels': barcodeLabels,
  'vector-trace': vectorTrace,
  'comic-pages': comicPages,
  music: music,
  'sound-effects': soundEffects,
  audiobook: audiobook,
  'podcast-master': podcastMaster,
  'adaptive-music': adaptiveMusic,
  'lip-sync': lipSync,
  'sound-library': soundLibrary,
  'practice-tracks': practiceTracks,
  slides: slides,
  'data-report': dataReport,
  research: research,
  diagram: diagram,
  spreadsheet: spreadsheet,
  course: course,
  resume: resume,
  'knowledge-base': knowledgeBase,
  'searchable-scans': searchableScans,
  'fillable-forms': fillableForms,
  'document-diff': documentDiff,
  ebook: ebook,
  'mail-merge': mailMerge,
  'citation-check': citationCheck,
  'small-tool': smallTool,
  'chrome-extension': chromeExtension,
  'website-audit': websiteAudit,
  'mcp-server': mcpServer,
  'folder-cleanup': folderCleanup,
  'release-notes': releaseNotes,
  'mobile-app': mobileApp,
  'desktop-app': desktopApp,
  automation: automation,
  'agent-evals': agentEvals,
  'local-extraction': localExtraction,
  'data-import': dataImport,
  ...setups,
}
export const apps: App[] = appIds.map((id) => all[id])
export const appOf = (id: string): App | undefined => apps.find((a) => a.id === id)
