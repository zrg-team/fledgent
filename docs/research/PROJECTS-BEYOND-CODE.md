# Project Detail for different kinds of work

**[Task t-032](../../.tasks/t-032.md) · 2 January 2027 · Atlas**

[Try Night Passage](../ui-concepts/projects-for-everyone.html) · [Start from Folder](../ui-concepts/projects-for-everyone.html#setup) · [Go to Project type](../ui-concepts/projects-for-everyone.html#kind) · [Open Projects](../ui-concepts/projects-for-everyone.html#projects)

## Design decision

The user clarified on 2 January 2027 that the choice in setup should shape the whole project detail experience. Moving cards on Summary left a filmmaker and a writer looking at almost the same screen. The new proposal starts each project on the thing the person is making. A film opens on a playable cut. A book opens on the manuscript. A planner sees dates and outstanding decisions. A developer sees the change under review.

In the [2 January prototype](../ui-concepts/projects-for-everyone.html), the selector next to the project name changes the three leading pages as a set. On narrow windows it becomes a menu. The rest of the project stays in place. Each type keeps its own sample work for each project until the tab reloads. **General** opens the original Overview and removes the three specialized tabs. The visible switch is especially useful for comparing the proposal. For a production version, I recommend a single compact type control on desktop too.

## What to try

The following flows describe the [interactive HTML](../ui-concepts/projects-for-everyone.html) built on 2 January 2027. Open each link in a fresh tab or use the selector in the file.

| Project type | Dedicated pages | A test that crosses pages |
| --- | --- | --- |
| [Media](../ui-concepts/projects-for-everyone.html#media) | Screening, Shots, Review | Play or scrub the 35-second illustration. Add a note on the boat. In Shots, switch its color grade. In Review, click the note to revisit the exact moment. Resolve it and export the notes. |
| [Writing](../ui-concepts/projects-for-everyone.html#writing) | Manuscript, Sources, Proof | Edit chapter two. Attach the harbor photograph as a citation. Read the updated spread, follow the footnote back to the source and export the manuscript. |
| [Planning](../ui-concepts/projects-for-everyone.html#planning) | Schedule, Board, Decisions | Choose the boathouse for the screening. Booking moves to In progress. Shift the dates, move the item to Done on Board and check the schedule. Reopening the decision restores the block. |
| [Software](../ui-concepts/projects-for-everyone.html#software) | Changes, Checks, Release | Inspect the failure at frame zero. Apply the proposed change from `||` to `??`. Three examples now pass. Mark each file reviewed to unlock export of release notes. |
| [General](../ui-concepts/projects-for-everyone.html#standard) | Existing project pages | Open Summary and Map. Switch back to Writing and find the edit still there. |

The mock starts on a finished sample project so the work is visible immediately. The folder-plus action and Projects → Add project lead to the setup flow. **Project type** follows **Folder** and previews the page names. It uses the existing Back, Continue and Finish later actions. **General** is the default for a new selection. New folders continue to **Idea** and discovered folders to **Compare**. Already configured projects open directly.

## How this fits the product

Sources below were checked on 2 January 2027. The mock uses the working tree based on `c5e0b6c`.

- [VISION.md](../VISION.md) describes leading a project by reviewing results and pointing out what should change. The film note anchors a request to a moment. A citation anchors an editorial decision to a chapter. Both are specific enough to take back to a collaborator.
- [AgentView](../../apps/ui/src/app/AgentView.tsx), [AgentTabs](../../apps/ui/src/app/AgentTabs.tsx) and the [tab model](../../apps/ui/src/app/tabs.ts) provide a common header and page navigation. The prototype adds distinct destinations there. Existing Overview, Running, Sessions, Files, Tasks, Team, Memory and the other shared pages remain accessible. A short row in [Summary](../../apps/ui/src/features/overview/Summary.tsx) links back to the work with live counts from the sample. The existing Summary cards retain their order.
- [Setup](../../apps/ui/src/features/setup/Setup.tsx), the [step model](../../apps/ui/src/features/setup/model.ts) and the [unfinished setup store](../../apps/ui/src/features/setup/store.ts) provide the two initial paths and resumption. A type selects visible project pages. It grants no permissions and selects no client.
- The [UI principles](../principles/UI-UX.md) call for flat project navigation, a concise Overview and one source of state for each feature. The three extra tabs increase navigation density. The prototype's Board uses fictional event items. Shipping a separate task store would conflict with those principles. A production Board and Schedule should use the [existing task records](../../apps/ui/src/features/tasks/Tasks.tsx), respect Tasks being off and offer the existing setup before writing anything.
- [Anthropic’s Cowork overview](https://claude.com/product/cowork), accessed 2 January 2027, describes work in terms of outcomes and selected folders. It supports a question phrased around the work. It does not establish which project types people need.

## Scope and next test

The [2 January mock](../ui-concepts/projects-for-everyone.html) bundles the [sample app](../../apps/ui/src/services/api.ts) and [setup illustrations](../assets/bit/) into one HTML file. The train, harbor, light and boat scenes are original animated SVG drawings with a simulated waveform and no soundtrack. The chapters, sources, people, schedule, code and checks are fictional. The three Markdown exports are real local downloads. Reloading clears edits and choices. Sample sessions and files on shared pages still use existing demo data and can be unrelated to Night Passage.

The mock does not import a movie, edit actual project files, publish a release, run a repository test suite, synchronize tasks or start a real client. The choice of four specialized project types is a design proposal. I found no usability evidence that those four are sufficient. A useful first test is to ask a filmmaker to request a change to a particular shot, then ask a writer to verify the source of a paragraph, without explaining navigation. Measure whether each person lands on the work, returns to the exact point and can still find shared project tools.

## Verification on 2 January 2027

Playwright in local headless Chromium on Windows exercised the four workflows, inspected the three downloaded Markdown files, switched to Overview and Sessions, opened General, switched between Summary and Map and verified the original 15 tabs on the first sample project. It checked state isolation between projects, both setup paths through Ready, the keyboard selection, Back, Finish later, resumption and reopening the setup from the header.

The twelve project pages were checked at widths of 400, 580, 820, 1060 and 1330 pixels in English on Graphite and Vietnamese on Paper. All 120 checks found no horizontal overflow in the measured workspace, project header, stage or body. The tab row can scroll inside the header. The final runs recorded no page errors or external requests. These checks do not cover native desktop integration, actual project data or a usability study.
