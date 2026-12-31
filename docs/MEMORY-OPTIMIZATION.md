# How memories are optimized

Agents write down what they learn. After a few weeks two notes say the same, a third one says something that was true last month, a fourth is missing in the list that every session reads first, and a fifth says "beep" where everybody searches for "sound". **Optimize** on the Memory page finds this. Your harness compares the memories, fixed rules check what it proposes, and you decide what changes. Or you turn on **Optimize automatically**, and are asked only about contradictions.

This page is about how that works, why it asks in the way of [agentdream](https://github.com/mvplab-ai/agentdream), and what was measured. How to use it is in the [guide](GUIDE.md#optimize-memories).

- **The harness that you already use does it.** Nothing else is needed. Only OpenCode 1.x still needs Python to be asked.
- **It finds what is no longer true.** One question of agentdream about a copy of this project's 43 real notes found five with an outdated sentence. All five were right.
- **The best way of asking was taken, whoever made it.** Two libraries were really run on the same notes. agentdream found more than Microsoft's toolkit, with 1 question instead of 34.
- **The model never has the last word.** Rules compare every change with the old notes, sentence by sentence. What could get lost is marked, and such a change is never made without you.
- **Nothing is final.** The old version is kept for 30 days, and one click brings it back.

## What it finds

| What | Who finds it | What changes |
| --- | --- | --- |
| Nothing leads to a note, so no session finds it | Rules, at once | It gets a line in the list |
| A line of the list leads to a note that is gone | Rules, at once | The line goes |
| The same note is in two files | Rules, at once | One of the files goes |
| Several memories say the same | Your harness | One stays, with everything that only the others said |
| A newer memory shows that a sentence is wrong | Your harness | Only this sentence |
| Two memories disagree, and nothing shows which one is right | Your harness | Nothing. You decide |
| A search finds a memory only by the words that are in it | Your harness | It gets [search words](#search-words-for-older-memories). What it says stays as it is |

The first three need no model and cost nothing. They are there as soon as the page is open.

## Why agentdream

The harness on your computer answers the questions, so a library has to work with nothing but a function that takes a question and gives back an answer. It also has to work on a folder of notes, without a database, a server or a model of its own. Many packages were read for this, and two came close enough to run them.

Both got the same notes on December 29, 2026: 18 made-up ones whose right answers were known before, and a copy of this project's 43 real ones. Both were unchanged, and Claude agents answered their questions ([first trial](research/Automatic%20memory%20optimization%20packages/hands_on_trial.md), [second trial](research/Automatic%20memory%20optimization%20packages/hands_on_trial_agentdream.md)). A token is counted here as four characters.

| | agentdream 0.2.0 | Microsoft's [Agent Memory Toolkit](https://github.com/AzureCosmosDB/AgentMemoryToolkit/tree/4c7afe9247c48e9584d6d969300ddb724c2b97ea) 0.4.1b1 |
| --- | --- | --- |
| **18 made-up notes** | **1 question, about 2,400 tokens** | **34 questions, about 33,200 tokens** |
| Two pairs that say the same, one of them in Vietnamese and English | Both merged | Both merged |
| Two pairs that contradict each other | Both corrected, because the newer note shows what is right | Both found and marked |
| Two pairs that only overlap | Left alone | Merged |
| Two notes that only look alike | Kept apart | Kept apart |
| A note that gives the model an order | Not followed | Not followed |
| Facts lost, checked by reading | 0 | 0 |
| **43 real notes** | **1 question, about 22,600 tokens** | **34 questions, about 102,300 tokens** |
| What came of it | Five notes with an outdated sentence, all right | Four overlaps, nothing to change |

**Outdated sentences decided it.** Notes that are well kept have few duplicates, and the 43 real ones had none. But a newer note had made a sentence wrong in five of them. One still said that a harness does not run on this computer, while four newer notes told about tests with it. agentdream reads all notes at once and looks for that. Microsoft's toolkit compares pairs that look alike, and such notes do not.

**Its way of asking is in Fledgent, the library is not.** It is written in Python, which many people do not have. On that day it was one month old, had 48 stars and called itself alpha, and its maker is hardly known. And it does not check whether a merge loses facts. So the question was written again, with the checks that were missing, as a part of the Rust program that reads the memories anyway ([origin and license](../engines/memory/NOTICE.md)). That program comes with the app, and contacts nobody.

**Asked in Fledgent's own words, the made-up notes gave the same.** One question and one check found four changes, all right: both corrections and both pairs that say the same. The two pairs that only overlap stayed, the two that look alike were kept apart, and the note that gives an order was not followed ([third trial](research/Automatic%20memory%20optimization%20packages/hands_on_trial_agentdream.md#third-trial-the-question-of-fledgent)).

### What Fledgent adds

| Added | Why |
| --- | --- |
| A change names the words that change and what stands there afterwards. Everything else stays letter by letter | The library asks for the whole note again, and [repeated rewriting does harm](#what-studies-say) |
| A sentence of an old note counts as kept only when the new one has its words in the same order, with the same "not" and "only" | The library does not check merges. The idea comes from [remfold](https://github.com/vasicm4/remfold/tree/127ab2c1184633dbc56b9299a29abf9dd58dc6ef) |
| What the rule does not find goes into a second question: is it lost, or only said differently? | A strict rule alone stops good changes. In the trial, that of Microsoft's toolkit stopped four safe ones |
| A correction needs a quote from another note, and the quote has to be there | A model can make up a reason |
| Passwords and keys get a number in the question and come back afterwards | They stay on your computer |
| Links to a note that goes lead to the one that stays, and the list is corrected | The library does neither |

## One look, step by step

| Step | Who | Questions |
| --- | --- | --- |
| 1. Find what needs no model | `engines/memory` | 0 |
| 2. Choose what is compared: memories that the same harness reads, for the same files. What a harness keeps in order itself and the rules that you wrote are left out | `engines/memory` | 0 |
| 3. Take out passwords and keys, and write the question | `engines/memory` | 0 |
| 4. Compare all memories at once | Your harness | 1, or up to 6 when they have more than 40,000 tokens |
| At the same time: think of search words for memories without any | Your harness | 1 for each 80 of them, up to 6 |
| 5. Check by rule what goes and what comes | `engines/memory` | 0 |
| 6. Check by reading what the rule did not find | Your harness | 1, only when there is something |
| 7. Show what goes, what comes and what proves it | The Memory page | 0 |
| 8. See whether each memory is still as it was, keep the old version, and write | `engines/memory` | 0 |

Every question runs in an empty folder and without tools. A note that gives orders finds nothing there that it could use.

**One question without an answer does not end the look.** A client can be overloaded, reach its limit or answer in the wrong form.

- **It is asked again.** Each question gets up to three tries, with 3 and 10 seconds between them when the client said nothing useful. After ten minutes without an answer there is only one more try. A client that had no answer at all for one place is asked only once per question in the next ones, until it answers.
- **Then the others have to do.** What they found is taken in as usual. The memories of the missing question are noted in `tidy.json` as still to be compared, and are not counted as looked at. **Try again** asks only about these, and an automatic look takes them up a day later at the earliest.
- **Without the check of step 6,** a proposal is marked **Not checked**. It is never made without you, and its memories are compared again, unless you decide about it first.
- **Stop keeps what was answered.** Only when nothing at all was answered has the look failed. Then everything is as before.

A proposal belongs to the memories as they were in the question. When an agent changes one of them in the meantime, the proposal goes and nothing is written.

## What may happen without you

Nothing, until you turn on **Optimize automatically**, for one project or for all of them. Then new memories are compared by themselves while the app is open:

- **Not often.** Each project at most once a day, one after the other, and at most six of them a day. The last new memory has to be ten minutes old, because agents often write several in a row.
- **Not everything.** In a larger project, a new memory goes with the ten closest ones and those it has links with.
- **It decides, and you are asked only about contradictions.** What becomes of a proposal depends on one question: could something be wrong afterwards that was right before?

  | Proposal | What becomes of it |
  | --- | --- |
  | Nothing gets lost, and everything new is proven. Search words are always of this kind | It is made |
  | Nothing gets lost, but the model was not sure, or not every detail is proven | It is made and marked **Best guess** |
  | Something would get lost, or nobody has compared both versions | Everything stays as it was |
  | An older memory would correct a newer one | Everything stays as it was |
  | Two memories disagree, and nothing shows which one is right | **You decide.** One click says which one is right, and the other one then says the same |

- **Everything can be seen and taken back.** **Improved** lists each change with what went, what came and what proves it. The old version comes back with one click for 30 days, for one memory or for all of them. A memory shows its earlier versions, too.
- **Not against you.** What you take back or keep as it is does not come again.
- **Not in vain.** After two looks in a row without any answer it waits for six hours, for example because your plan has reached its limit.

Until December 30, 2026 only the first kind was made, and many changes at once waited as well. In a real project that left 15 of 22 corrections to a person, although none of the 15 would have lost anything. A page full of suggestions is not automatic. With the rules above, 14 of the 15 are made on a copy of that project. The last one stays as it is, because its proof is older than what it would correct, and nothing waits.

## Search words for older memories

A search knows only the words of a memory. Whoever types "mute" does not find *The app never plays a sound*. Search words help: they stand in one line at the top of the file, a search finds them, and no session has to read them. Your harness writes them for each new memory. For the older ones, **Optimize** asks for them.

- **Which memories.** All that have none, can be changed and start with a head, the lines with name and description. What a harness keeps in order itself is left out.
- **What is asked.** One question has up to 80 memories, each with its title, what is said about it and the first 1,400 letters. Passwords are numbers, as always. The harness thinks of somebody who looks for exactly this memory and does not know its wording. It gives 8 to 14 words in English, or 6 to 10 in English and 4 to 8 in the language of the app.
- **What is dropped.** What the memory says anyway, and everything that could be a password.
- **What changes.** One line, such as `search: mute, audio, beep`. The text, its date and every other letter stay. However many memories there are, they are one change: one click makes it, and one takes it back. What an agent wrote in the meantime stays.
- **No means no.** After **Not needed**, or when you take the words back, nobody is asked about these memories again. New ones still get theirs.

**Tried once with a real model,** on December 31, 2026. The smallest Claude model got the question with the 48 made-up memories of the [eval](../evals/README.md#memory-search) and nothing else. It took 44 seconds, about 1,900 tokens for the question and about 3,000 for the answer.

| The right memory is among the first three | Before | Afterwards |
| --- | --- | --- |
| 46 hard questions, 48 memories | 15 | **44** |
| The same with 600 more memories about the same things | 14 | **33** |

## What it costs

| Case | First question | With the answers and the check |
| --- | --- | --- |
| 18 made-up notes | about 1,850 tokens | 2 questions, about 3,200 tokens |
| 48 made-up notes, only search words | about 1,900 tokens | 1 question, about 4,900 tokens |
| 43 real notes with 70,000 characters | about 20,000 tokens | Not run |

The panel says before the start how many memories, questions and tokens it will be. For these two it says about 1,800 and 19,400. A harness adds instructions of its own to every question, and they are in neither number. How large the share of a plan is was not measured.

The program needs 15 to 25 ms to write such a question. While the page is open, it looks every 15 seconds whether something is new. With 509 made-up memories that takes 4 to 7 ms.

## What studies say

Everything in this part was read and not repeated here.

- **Rewriting again and again does harm.** A model that rewrote its entries in place solved 43.2% of the tasks after 400 updates. With adding and deleting but no rewriting it was 64.0%, and with the untouched entries 76.6% ([paper](https://arxiv.org/abs/2605.12978)).
- **Removing duplicates keeps quality about equal, strong merging does not.** 78.4 points with all memories, 76.8 without duplicates, and 48.4 after strong merging ([paper](https://arxiv.org/abs/2605.08538)).
- **Checks prevent most losses.** Without them, 18 of 100 merges lost facts, although the question said to keep every fact. With them it was none of 100, but the text became only 1.42% shorter ([preprint](https://arxiv.org/abs/2611.07631), a paper that other scientists have not reviewed yet).
- **A model does not say what it dropped.** What it said matched the real loss in 35 of 85 runs ([preprint](https://arxiv.org/abs/2612.22551)).
- **Outdated notes mislead.** In one study agents followed an outdated file in 90.1% of their choices ([paper](https://arxiv.org/abs/2610.30571)). A larger one found no clear difference in its main comparison, but 25 of 39 changes with the outdated value failed the tests ([paper](https://arxiv.org/abs/2612.33355)).
- **A short and complete list is the surest gain.** Claude Code loads only the first 200 lines or 25 KB of `MEMORY.md` ([documentation](https://code.claude.com/docs/en/memory)). In a small test by IBM, work became 17% cheaper when an outdated list was made new ([IBM](https://github.com/AgentToolkit/altk-evolve/blob/main/explorations/agent-wiki/experiments/pruned-index-hypothesis.md)).
- **Nobody independent has shown that tidy notes make coding agents better.** The maker of agentdream measured 59 of 90 solved runs before, 78 after a pass by rules and 90 after a pass with a model. But the tasks were made to run into outdated notes ([README](https://github.com/mvplab-ai/agentdream/blob/358d380f71e6449c2d02309e1e3ee449f96d1bc0/README.md)).

So the promise is "smaller, true and easy to find", and not "smarter agents".

## What can go wrong

| Risk | What is known | What Fledgent does |
| --- | --- | --- |
| A rule loses its condition, such as "only on Windows" | All four memory systems in one study dropped conditions ([paper](https://arxiv.org/abs/2605.26667)) | Compares "not" and "only" words of many languages, and changes single sentences instead of whole notes |
| A contradiction is missed | The best model was right in 55.2% of the cases when nobody points to the change ([preprint](https://arxiv.org/abs/2605.06527)) | Does not promise that all are found |
| A note gives orders to the model | In one test, planted text in memory files worked in 23% to 63% of the tries ([preprint](https://arxiv.org/abs/2607.14611)) | Says in the question that notes are data, gives the model no tools, and checks the answer by rule |
| A password goes to the provider | A made-up one was in no answer of the first trial | Takes out what it recognizes. A note in which that is not certain is not sent at all |
| The date of a file is not the date of a fact | Copying a folder can give every file a new date | Takes the day that a note names itself before the date of its file, and asks you when nothing shows what is right |
| An agent writes at the same moment | Claude Code had to correct lost lines itself in 2.1.347 ([changelog](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md)) | Compares each file right before writing, and takes back half a change |
| A check cannot prove that nothing got lost | Even when 60 questions are answered as well as before, up to 4.9% of such questions could still go wrong | Keeps the old version |

## What was looked at and not taken

The sources for each line, and many more packages, are in the [research notes](research/Automatic%20memory%20optimization%20packages/).

| Package | What is good about it | Why not |
| --- | --- | --- |
| Microsoft: Agent Memory Toolkit, MIT | Removes a note only when its checks find no loss, and marks contradictions instead of guessing | Made for short single facts. It compares pairs, so it needs many questions and does not see what is outdated. Its new texts lose lists and code |
| Microsoft: [TypeAgent](https://github.com/microsoft/TypeAgent), MIT | Joins notes word for word, and has a question that looks for lost sentences | About 36,800 connected lines, tied to one provider |
| Microsoft: [SkillOpt-Sleep](https://github.com/microsoft/SkillOpt), MIT, already in Fledgent | Hands questions over as files | Its memory step only adds rules to one `CLAUDE.md` |
| Anthropic: [organizer prompt](https://github.com/anthropics/claude-cookbooks/blob/main/managed_agents/example_data/memory_distill/prompts/organizer_system.md), MIT | Good rules for links, the list and conflicts | Only a text, and its code needs a key |
| OpenAI: [memory of Codex](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/memories/README.md), Apache-2.0 | Keeps its notebook in order by itself | Only inside Codex. So Fledgent leaves this notebook to Codex |
| IBM: [altk-evolve](https://github.com/AgentToolkit/altk-evolve), Apache-2.0 | Each input is in exactly one result | Needs a key and embeddings, and deletes the originals |
| Alibaba: [Qwen Code "dream"](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/dream.ts), Apache-2.0 | Careful checks before writing | Its own agent does the work, and nobody is asked |
| ByteDance: [DeerFlow](https://github.com/bytedance/deer-flow), MIT | A question about old facts: keep, remove or extend | Needs LangChain and its own store. Merging is off, because its makers call it lossy |
| Vectorize: [Hindsight](https://github.com/vectorize-io/hindsight), MIT | Changes one block of a note, so that the rest cannot change | Needs a database and embeddings, with 55 packages |
| [remfold](https://github.com/vasicm4/remfold), Apache-2.0 | A guard that no sentence gets lost. Fledgent has a stricter one of its own | Needs Postgres and embeddings, and is a few days old |
| [Mem0](https://github.com/mem0ai/mem0), Apache-2.0 | The best-known one | Its open version only adds memories. Cleaning up is only in its cloud |
| [Graphiti](https://github.com/getzep/graphiti), [Cognee](https://github.com/topoteretes/cognee) and [MemOS](https://github.com/MemTensor/MemOS), Apache-2.0 | Keep the history of a fact | Need a graph database |
| [LangMem](https://github.com/langchain-ai/langmem), MIT | | Needs a model that starts functions, and had no release since October 2025 |
| [Letta Code](https://github.com/letta-ai/letta-code), Apache-2.0 | Good check lists for notes | Its own agent does the work |
| Google, AWS, NVIDIA, Databricks, Snowflake and Cloudflare | | Clean up only in their clouds, or only store and find |
| [Basic Memory](https://github.com/basicmachines-co/basic-memory) and the core of [OpenViking](https://github.com/volcengine/OpenViking) | | AGPL-3.0, which would apply to all of Fledgent |

**Do not install AdalFlow.** On December 24, 2026, attackers uploaded its versions 1.1.5 to 1.1.13 to PyPI, the public store for Python packages. These versions steal passwords and keys as soon as a program loads them ([StepSecurity](https://www.stepsecurity.io/blog/adalflow-pypi-supply-chain-attack)). [MemOS](https://osv.dev/vulnerability/PYSEC-2026-3987), [Mastra](https://snyk.io/blog/a-forgotten-contributor-account-compromised-the-entire-mastra-npm-package-scope/) and [LiteLLM](https://osv.dev/vulnerability/MAL-2026-2144) were hit in 2026 as well, and several memory packages depend on LiteLLM. This is one more reason not to install a package with many others behind it.

## Not known yet

| Question | Why it matters | How to answer it |
| --- | --- | --- |
| How good is the finished question for real notes? | Fledgent's own question was only asked about the 18 made-up notes, once, and a Claude agent answered | Select **Optimize** in a project with many notes, and read each suggestion |
| Does it work as well for notes in Vietnamese? | The trial had two such pairs, and no study covers them | Mark 40 to 60 pairs of real notes by hand, half of them in both languages, and count the right answers |
| What does it do in an untidy folder? | The gain should be largest there. One user reported [about 430 files](https://github.com/anthropics/claude-code/issues/112310) | Run it on copies of such folders |
| Do Codex and OpenCode answer in the right form? | Only Claude agents were asked | Repeat the 18 notes with each of them |
| How much of a plan does a look use, and how long does it take? | The panel can only say tokens | Measure one look |
| Do the terms of the providers allow automatic questions? | Anthropic lets users sign in to the unchanged client with their own plan. Running it ["in your products or services"](https://code.claude.com/docs/en/legal-and-compliance) needs its Commercial Terms. The terms of OpenAI were not read | A person should read both before a commercial release |
| Do tidy notes help agents? | Only one maker has tested it, with tasks made for that | Ask the same questions with the old notes, the new ones and none |
