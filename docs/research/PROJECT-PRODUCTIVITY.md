# Fledgent project productivity review

Local snapshot on 2 January 2027 at 03:11 ICT. The board was changing during the investigation. All counts below refer to that snapshot. The session scan covers six recorded start dates. Board status covers the whole board. The two populations overlap only partially.

## The most useful decisions

1. **Unblock the dependency chain.** Four unfinished tasks have unmet dependencies. T-039 precedes T-040, which precedes T-041, which precedes T-042. Finish or review T-039 first. Separately, T-006 needs both T-003 and T-012.
2. **Improve the evidence on completed work.** Five of 30 solves carry checklists. All five were complete, but the other 25 give no checklist evidence. On the next batch, record an acceptance condition and a link to its result. For a design task this could be a reviewed screenshot. For a code task it could be a relevant test and its final result.
3. **Investigate type checking first.** Seven of 19 sessions with a recognized type check recorded a failure, compared with one of seven for builds. Separate failures present on the starting revision from regressions, and preserve the last result after retries.
4. **Leave the quality ranking open.** There is no command with observed results from multiple harnesses in this sample. The two shared tasks each have a single collective outcome. Neither supports a head-to-head quality claim.

## Delivery

The board has 43 tasks. Thirty are Done (69.8%), six are in progress and seven remain to do. Four of the 13 unfinished tasks are blocked. There are 37 linked runs across 33 tasks.

| Exclusive attribution | Done | Total | Done with one linked run | Done with a checklist |
| --- | ---: | ---: | ---: | ---: |
| Codex alone | 15 | 20 | 15 | 1 |
| Claude Code alone | 10 | 11 | 9 | 3 |
| Shared by both | 2 | 2 | 0 | 1 |
| No linked run | 3 | 10 | 0 | 0 |
| **Distinct tasks** | **30** | **43** | **24** | **5** |

Including shared work, 17 of the 22 tasks involving Codex are Done. For Claude Code the count is 12 of 13. Both participated on T-001 and T-011. Counting those tasks once gives 27 linked solves, plus three without a linked run. Among the 27 linked solves, 24 have one run (88.9%). Multiple runs can include collaboration, continued sessions or review.

Assignment tells a different story. The Codex assignee has 10 of 14 tasks in Done and the Claude assignee has 5 of 5. Nineteen tasks are unassigned, including 14 solves. Use the assignee view for responsibility and the harness view for technology decisions. Even an identical display name cannot prove who did the work.

## Evidence available without Tasks

| Harness | Scanned sessions | Cross-folder | Eligible | With recognized checks | All passed | Mixed | All failed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Claude Code | 86 | 55 | 31 | 0 | — | — | — |
| Codex | 67 | 2 | 65 | 20 | 12 | 4 | 4 |
| OpenCode | 1 | 0 | 1 | 0 | — | — | — |
| **Total** | **154** | **57** | **97** | **20** | **12** | **4** | **4** |

The scan also identified 412 child logs and skipped zero logs. Cross-folder restrictions remove a much larger share of Claude Code history (55 of 86) than Codex history (2 of 67). The remaining 77 eligible sessions without a recognized result can include manual work, unsupported commands or incomplete logging.

Coverage was 20/97 (20.6%). Twelve of those 20 sessions had only passing checks. The 60% figure describes this small subset. Commands contributed 26 results because a session can run several checks. All were attributable to Codex. The only retained scored skill evaluation used Claude Code and scored 100% both with and without the skill. That trial shows no improvement on its examples.

| Recognized command | Passed | Recorded a failure | Total |
| --- | ---: | ---: | ---: |
| npm run typecheck | 12 | 7 | 19 |
| npm run build | 6 | 1 | 7 |

Failures survive successful retries in the session summary. These counts cannot establish the final build status or defect escape rate.

## Time and interaction

The read-only work reader could identify 36 distinct sessions from 37 run records. The following narrower sample includes only solved tasks with one linked run and one participating harness. Both columns use medians across the linked sessions, which may contain additional work.

| Harness | Sessions | Active time | Turns |
| --- | ---: | ---: | ---: |
| Codex | 15 | 22 min | 4 |
| Claude Code | 9 | 61 min | 3 |

The workloads, models, permissions and acceptance tests were not controlled. A longer session could reflect a more difficult task, more review, more work in one conversation or differences in event timing. In the wider linked sample, tool errors appeared in all 15 Claude Code sessions and none of 21 Codex sessions. The [Claude Code reader](../../engines/live/src/clients/claude/work.rs) and [Codex reader](../../engines/live/src/clients/codex/work.rs) use different event types. A tool may also return a failed command inside a successful tool response. Treat these error counts as a reason to investigate instrumentation before using them to compare harnesses.

## How the snapshot was checked

The application board parser resolved task stages, run links, owners and dependencies. The saved project scan supplied session and command totals. A project-scoped, read-only aggregate of cached scan facts merged duplicate session and command records, excluded cross-folder checks and reconciled both commands with the saved totals. Database-backed sessions can bypass the file cache. Here the remaining single OpenCode session accounts for the difference in session counts, and every recognized command result is already explained. The live work reader supplied aggregate effort from linked sessions. At 03:14 ICT, the updated project scanner and UI aggregation reproduced the same per-harness totals, coverage, outcomes and command counts. No model was asked to grade answers.

The [Productivity guide](../PRODUCTIVITY.md) explains the dashboard's independent recent-session sample, the sources and a controlled comparison protocol. For the next comparison, run representative tasks independently from the same revision and grade each result with the same acceptance criteria. Record time to an accepted result, user interventions, rejected work and subsequent regressions. Those measures would resolve questions that today's board and session traces cannot answer.
