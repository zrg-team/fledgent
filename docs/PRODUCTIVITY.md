# Reading project productivity

Open **Productivity** from the main menu for all projects or from a project's usage tabs for one folder. **Overview** works with Tasks off. Select a harness to inspect its activity, commands, recent performance and skill tests. Select the same row again to return to the full project. Open **Task outcomes** to load boards, compare solo and shared work by client, or group tasks by assignee. Refresh to pick up edits made while the page is open.

A harness is the client that runs the model. A task assignee can be a person or an agent. A project can use multiple harnesses, and an assignee can work through more than one. Fledgent keeps these identities separate.

## What to inspect first

| Question | Where to look | What to do with the result |
| --- | --- | --- |
| How much work reached Done? | Task outcomes → Tasks solved | Open the solved list and sample the actual deliverables. Review open steps first. |
| What is holding up work? | Waiting on other tasks | Follow the named dependencies to the first unfinished prerequisite. A missing task file also blocks a dependency. |
| Can I trust a high pass rate? | Check coverage beside All passed | Read both denominators. If 1 of 50 sessions ran checks and it passed, evidence covers just 2% of eligible sessions. |
| Where do checks break? | Checks | Compare passes and failures for the same command within a single project. Commands with the most recorded failures come first. Investigate the baseline and retries before assigning blame. |
| Is a harness becoming harder to use? | Recent sessions | Compare median active time, turns and recorded tool errors with similar work. Inspect the sessions for repeated attempts, waits and changes in task scope. |
| Did a skill improve answers? | Skill tests | Compare answers on the same examples without and with the skill. A tie gives no evidence of improvement. |
| What changed recently? | Sessions chart and Task outcomes → Activity | Compare the selected window with the preceding window of equal length. Check whether a new project, harness or incomplete day changed the mix. |

## Evidence that survives turning Tasks off

**Session activity.** The scan counts a session once per project, merges duplicate log fragments and excludes child logs. Active days count distinct local dates with sessions. The recorded date is the session start, so a session that spans midnight contributes to one date. All time includes undated sessions and shows the last 14 days in the chart. The other ranges use 7, 14 or 30 calendar days including today. The first and last partial days can distort comparisons. Across projects the same session can appear in multiple folders.

**Check coverage.** Eligible sessions are those with attributable scan data that stayed within the project. Coverage divides sessions with a recognized check by eligible sessions. The scanner accepts a [limited list of plain commands](../engines/app/src/rules.rs), including common tests, builds, type checks and linters. A complex script, a manual inspection, a creative review or an unsupported log format can leave no recognizable result. Such work stays in the activity count. Missing data from older scans is excluded from the coverage denominator. A new project scan fills in the breakdown.

**Check outcomes.** Each distinct command contributes at most one result per session. A failure at any point takes precedence, including when a later retry succeeds. If all recognized commands pass, that session counts in **All passed**. A session with both passing and failing commands is mixed. A session with only failing commands is counted separately. The denominator for the pass rate is checked sessions. The command table counts command and session pairs, so its totals can exceed the number of checked sessions. A failed check may reveal a useful discovery. Use the final artifact and an independent acceptance check to determine whether the work succeeded.

**Performance.** Selecting one project reads up to 40 recent project sessions through the existing [recent work service](../engines/app/src/service/running.rs). The service caches this sample for up to ten minutes and provides no session dates. It stays separate from the date filter. The sample excludes unreadable sessions and those with no turns. Median active time uses positive measurements only. The number in parentheses counts timed sessions. [Active time](../engines/live/src/work/mod.rs) discounts idle gaps and known approval waits. A running command can keep the clock active. This measures effort within sessions. It cannot establish elapsed delivery time or time saved by a person.

**Error visibility.** The tool-error fraction counts sessions with any recorded tool error over sessions that report error data. Clients encode tool output, shell exits and rejected steps differently. A harness can report no tool errors even when the check scanner detects failed checks through another event. Use the fraction to investigate changes within a harness. A dash means there was no usable denominator.

**Skills.** Fledgent keeps the latest evaluation from each learning source in each project. Only ended evaluations with a completed, scored skill appear. The date is the test end date. The named harness ran the test. An example could originally have come from another client. The two percentages describe those examples only. A newer evaluation can replace an older one.

**Data quality.** Check the project's scanning preferences when coverage seems low. The [scan summary](../engines/app/src/learning/mod.rs) retains counts by day, client and recognized command. These added counts contain no prompts, terminal output or session identifiers. Opening Productivity starts no model runs.

## What a board adds

Projects with Tasks off contribute session evidence and skip the board reader. Unreadable board files produce a warning. The header shows how many projects supplied boards. Treat the results as a partial sample when the count is low.

- A solve is a distinct task currently in a Done column. A time filter selects tasks with a linked run in the period. The current board does not give a complete history of transitions, reopens or acceptance dates. Avoid interpreting these counts as tasks completed per week.
- **Solo** divides solved tasks linked exclusively to one harness by all tasks linked exclusively to it. The entire run history determines whether a task was shared, even when a second harness participated outside the selected period.
- Shared tasks appear once per participating harness in the task comparison and once in the project total. A task without a linked run remains unattributed. An assignee's name never substitutes for run evidence.
- **One run** divides solves with exactly one linked run by solves with a linked run. A single run may contain many attempts or requests for clarification. A second run can represent a review or handoff.
- **All checked** uses solved tasks with checklists. Read the separate count without a checklist. Checkmarks show recorded follow-through. Evidence of correctness comes from the result itself.

## How to compare harness quality fairly

Use the dashboard to choose a question worth testing. For example, does one harness fix a particular class of build failures more reliably?

1. Choose representative tasks across project areas and difficulty levels. Save a clean starting revision and a clear acceptance rubric for each. Include non-code tasks where relevant.
2. Run each harness independently on the same starting state with the same instructions, permissions, tools and time limit. Hold model and settings constant when possible. Otherwise label the comparison as a comparison of the full setups.
3. Repeat each task in fresh sessions. Keep timeouts and unsuccessful trials in the denominator. Record infrastructure failures separately. Avoid sharing one harness's answer with the next.
4. Grade the artifact with independent checks, a blinded human review or both. Record acceptance, regressions, user corrections and time to an accepted result. For design or writing, use concrete criteria such as required content, factual accuracy and usability.
5. Compare paired results. Show how many tasks both passed, only one passed or neither passed. Report sample sizes, variability and effort alongside acceptance. Review disagreements before generalizing. Two clients working together on one task supply one shared outcome.

The [SPACE framework](https://www.microsoft.com/en-us/research/publication/the-space-of-developer-productivity-theres-more-to-it-than-you-think/) explains why activity alone is insufficient. [Anthropic's agent evaluation guide](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) describes repeated trials, graders and outcomes. [METR's randomized developer study](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/) illustrates the importance of measuring completion time in a defined workload. These methods inform the comparisons above. The Productivity page reads existing evidence and does not perform a controlled trial.
