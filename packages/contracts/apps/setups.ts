import { seen } from './results'
import type { App } from './types'
import { audiobook } from './audiobook'
import { browserGame } from './browser-game'
import { carousel } from './carousel'
import { city3d } from './city-3d'
import { course } from './course'
import { dataReport } from './data-report'
import { diagram } from './diagram'
import { editRecording } from './edit-recording'
import { knowledgeBase } from './knowledge-base'
import { landingPage } from './landing-page'
import { launchFilm } from './launch-film'
import { logo } from './logo'
import { music } from './music'
import { pixelArt } from './pixel-art'
import { poster } from './poster'
import { print3d } from './print-3d'
import { research } from './research'
import { resume } from './resume'
import { scene3d } from './scene-3d'
import { shortVideo } from './short-video'
import { slides } from './slides'
import { soundEffects } from './sound-effects'
import { spreadsheet } from './spreadsheet'
import { storyFilm } from './story-film'
import { websiteAudit } from './website-audit'

/** One project setup uses one slot. Shared dependencies are owned once and removed together. */
function setup(id: App['id'], stages: App[], task: string, check: string): App {
  const skills = new Map<string, App['skills'][number]>()
  const tools = new Set<string>()
  const programs = new Map<string, App['programs'][number]>()
  for (const stage of stages) {
    // Use local tools for shared project files. A setup needs no extra server just to read a brief.
    for (const tool of stage.tools) {
      if (tool.startsWith('repo-')) tools.add(tool)
      if (tool === 'markitdown') tools.add('repo-docx')
    }
    for (const skill of stage.skills) skills.set(skill.id, skill)
    for (const program of stage.programs) {
      if (programs.get(program.id)?.need !== 'must') programs.set(program.id, program)
    }
  }
  const steps = stages.map(
    (stage, i) =>
      `${i + 1}. ${stage.id} — ${stage.skills.map((s) => s.id.split('/').at(-1)).join(', ')}`,
  )
  return {
    id,
    group: 'setups',
    skills: [...skills.values()],
    tools: [...tools],
    programs: [...programs.values()],
    brief: `Role: Coordinate a project across the following stages.
${task}

How to work
- Use the skills for the relevant stages, in order. Reuse existing work when a stage is already complete. Do only the stages the user asks for.
${steps.join('\n')}
- Keep a shared list of verified facts, source paths and decisions. Pass the editable output from each stage into the next. Keep originals intact and name unavailable tools or inputs. Do not publish or send drafts.

Prove that it works
- ${check}
- Inspect the handoffs and report any missing or untested pieces.

The result
- Return the files for each requested stage and a short index linking them.
- ${seen}`,
  }
}

export const setups = {
  'animated-series': setup(
    'animated-series',
    [storyFilm, music, shortVideo],
    'Build an episodic story around an original character. Keep proportions, colors and theme music consistent. Save a continuity sheet and cut a short teaser from the approved episode.',
    'Match character assets to the first episode and list every change explicitly.',
  ),
  'game-demo': setup(
    'game-demo',
    [pixelArt, soundEffects, browserGame],
    'Turn a character concept into a sprite sheet, action sounds and a playable one-level demo for touch and keyboard.',
    'Start, win, lose and retry twice without a stale score.',
  ),
  'steam-page': setup(
    'steam-page',
    [launchFilm, poster, landingPage],
    'Use supplied gameplay footage and verified features for a gameplay-first trailer, distinct screenshots and draft store copy.',
    'Tie each promise to a feature in the supplied build and flag missing footage.',
  ),
  'dual-lesson': setup(
    'dual-lesson',
    [research, course, audiobook],
    'Use the supplied readings to make a bilingual lesson with an offline quiz, cards, a spoken recap and a shared glossary. Use the requested languages.',
    'Keep terms and answer keys aligned. Verify voice availability for each language first.',
  ),
  'meeting-followup': setup(
    'meeting-followup',
    [editRecording, knowledgeBase, spreadsheet],
    'Use the timed transcript to separate decisions, proposals and open questions. Deliver minutes and an action sheet. Skip transcription when a transcript exists.',
    'Every commitment links to its source and unstated dates or owners stay blank.',
  ),
  'monthly-review': setup(
    'monthly-review',
    [spreadsheet, dataReport, slides],
    'Compare the period exports, list unexplained changes and make a review deck focused on decisions that need attention.',
    'Tie totals back to rows and keep unresolved IDs visible.',
  ),
  'product-launch': setup(
    'product-launch',
    [scene3d, landingPage, launchFilm],
    'Build an interactive preview from the approved product model, use it on the product page and create a short walkthrough.',
    'Use the same model and verified specifications in all three outputs.',
  ),
  'social-cut': setup(
    'social-cut',
    [editRecording, shortVideo, carousel],
    'Turn a recording into a chaptered edit, vertical excerpts and a swipe post linking to the original.',
    'Preserve meaning and record the source time of each excerpt.',
  ),
  'classroom-model': setup(
    'classroom-model',
    [city3d, print3d, poster],
    'Turn the chosen neighborhood into a simplified model, a printable version and a labeled map for a classroom.',
    'Show scale, map attribution, missing heights and fragile sections before printing.',
  ),
  'job-portfolio': setup(
    'job-portfolio',
    [resume, landingPage, websiteAudit],
    'Use verified work samples to tailor a CV, create a private portfolio page and check mobile and keyboard access.',
    'Check every claim against the source CV. Keep the portfolio local.',
  ),
  'team-onboarding': setup(
    'team-onboarding',
    [diagram, knowledgeBase, course],
    'Trace a typical workflow in the project, make a diagram and turn the guide into an exercise with an answer key.',
    'Check names against the project and have a new teammate follow the exercise.',
  ),
  'shop-launch': setup(
    'shop-launch',
    [logo, poster, landingPage, carousel],
    'Use approved prices and opening hours to prepare a visual identity, printed menu, launch page and social post.',
    'Compare prices, dates and names across all formats before publication.',
  ),
}
