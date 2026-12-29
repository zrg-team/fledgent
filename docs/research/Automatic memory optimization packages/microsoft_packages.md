# Microsoft packages and research code that automatically optimize the long-term memory of AI agents

State: 2026-12-29. Nothing was installed or run; source files were only downloaded and read.
Each claim carries its kind of source: [code] = read in source code or prompt files, [paper], [docs] = official product documentation or contract, [readme], [blog].
"Our situation" = Markdown notes as only truth, model reachable only as prompt text in / answer text out, no embeddings, permissive license, Python 3.10+ with pydantic.

## 1. SkillOpt and `skillopt_sleep`: what does memory evolution really do, what are its limits for a folder of notes, and what changed upstream?

### Takeaway

`evolve_memory` does not tidy memories. It adds a few general rules to one block in one file, the project's `CLAUDE.md`, and only when replayed tasks failed. Its gate accepts only a strictly better score, so a clean-up that keeps quality equal and makes the text shorter is always rejected. Leave `evolve_memory=False` for note folders. The reusable parts are the handoff of prompts as files and the replay idea, not the memory step. Upstream changed nothing about memory since the pinned commit; 14 of the 18 copied files are identical to upstream today, the other four differ by small fixes.

### Cited Findings

**What goes in, step by step**

- Exactly one memory file is handled: `live_memory_path = os.path.join(project, "CLAUDE.md")`. Not `~/.claude/projects/<project>/memory/`, not `AGENTS.md`, not Codex notes. [code] [cycle.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/cycle.py)
- Defaults: `evolve_memory` True, `evolve_skill` True, `edit_budget` 4, `gate_metric` "mixed" (half hard, half soft score), `gate_no_regression` False, `dream_rollouts` 1, `dream_factor` 0, `recall_k` 0, `auto_adopt` False, 400,000 tokens per night. [code] [config.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/config.py)
- Input is session transcripts, not the notes: a miner prompt turns each session into 0 to 3 tasks with checks. [code] [prompts.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/prompts.py)
- The memory is only context for replaying those tasks, and its full text goes into every replay prompt (`## Memory` section). [code] [backend.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/backend.py)
- Order in `consolidate()`: replay validation tasks for a baseline, replay training tasks, do the skill step, then replay the training tasks again with the new skill, collect failures, and ask for memory edits. [code] [consolidate.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/consolidate.py)
- Without failures there are no edits: `reflect` returns an empty list. Memory is therefore never changed just because it is long, doubled or outdated. [code] [backend.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/backend.py)

**Prompt and edits**

- The reflect prompt asks for at most N "short, GENERAL, reusable" rules and says that edits are appended to a "Learned preferences" block and that existing instructions cannot be deleted; a conflicting old rule must be answered with a forceful override rule. The answer is a JSON list of `add`, `replace`, `delete` with `content`, `anchor`, `rationale`. [code] [prompts.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/prompts.py)
- `memory.py` works only on `- ` bullet lines between the `SKILLOPT-SLEEP:LEARNED` markers. `add` is skipped only when the line is equal after lower-casing and whitespace clean-up. `replace` and `delete` find their target by a text fragment. Text outside the block is never touched. [code] [memory.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/memory.py)
- The module text promises "dedup near-identical lines, drop contradictions", but the file has no function for either: only exact-after-normalization duplicates are caught. [code] [memory.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/memory.py)
- "Dreaming" is about tasks, not memories: `dream_augment` wraps a task in three fixed phrases, `recall_similar` picks similar old tasks by word overlap. [code] [dream.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/dream.py)

**Gate and output**

- `evaluate_gate` accepts only when `cand_score > current_score`; equal means reject. [code] [gate.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/gate.py)
- Extra guards: optional "no task may get worse", a fresh final replay, and `reject_unverified` when validation and training tasks are not separate. [code] [consolidate.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/consolidate.py)
- Result is a staging folder with `proposed_CLAUDE.md` and a report. Adopting is a separate step that checks a hash of the live file and takes a backup first. It accepts only targets named `SKILL.md` or `CLAUDE.md`, so it cannot be pointed at a folder of notes without changes. [code] [staging.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/staging.py)
- Handoff: every model call is written to `PROMPTS.md` and `pending.json`, answers are read from `answers/<hash>.md`, and the run is repeated without state until all answers exist, about 3 to 6 rounds. This fits "prompt text in, answer text out" exactly. [code] [handoff_backend.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/handoff_backend.py)

**Changes upstream since commit 0d4e5f1 (2026-12-27)**

- 15 commits up to `ea37777` (2026-12-29). Sleep-related: first adoption without a skills folder (#595), crontab that is not UTF-8 (#591), limit on excerpts when repeated tasks are merged (#610). None touches memory, consolidation, dream, handoff or gate. [code] [commit list](https://github.com/microsoft/SkillOpt/commits/main)
- Comparison of all 18 Python files in the app's copy with upstream `main` today: 14 identical, among them `memory`, `consolidate`, `dream`, `gate`, `handoff_backend`, `prompts`. Four differ: `backend.py` (3 lines: reads command output as UTF-8), `mine.py` (at most 8 excerpts per repeated task), `staging.py` (first adoption without a skills folder), `types.py` (comment only). [code] [skillopt_sleep on main](https://github.com/microsoft/SkillOpt/tree/main/skillopt_sleep)
- The newest release is still 0.2.0 of 2026-07-02. The handoff backend, the token budget (#317), the per-task no-regression gate and the memory block fixes (#442, #480, #414) came later and are only on `main`, listed as "Unreleased". [code] [CHANGELOG](https://github.com/microsoft/SkillOpt/blob/main/CHANGELOG.md), [PyPI](https://pypi.org/project/skillopt/)
- The project calls Sleep a preview. [readme] [docs/sleep](https://github.com/microsoft/SkillOpt/blob/main/docs/sleep/README.md)
- The AgentOpt series lists SkillLens, SkillOpt, Resource2Skill, EnvOpt, EvalOpt and FreeHand. None is about memory. [readme] [AgentOpt page](https://microsoft.github.io/SkillOpt/agentopt/)

### Inferences

- For a folder with 5 to 300 notes the memory step has five blocking limits: one file only, append block only, driven by failures, strict improvement needed, and cost that grows with the folder because the full text is in every replay prompt.
- Of the four upstream fixes, the UTF-8 one matters most for us in principle (Windows, Vietnamese text), but only for backends that start a command themselves, not for the handoff the app uses.
- A gate for clean-ups must ask "not worse, and shorter or clearer" (non-inferiority), not "better".
- Contradictions would grow, not shrink: the prompt tells the model to add override rules on top of old ones.

### Gaps

- No measurement of memory evolution was found; all published Sleep results are about skills (see question 4).
- The app's adapter was read, but no run was made.

## 2. Which other Microsoft projects optimize memories, and which only store and retrieve?

### Takeaway

Four open-source projects from Microsoft or with Microsoft authors really improve stored memories: the Azure Cosmos DB Agent Memory Toolkit, the new TypeAgent memory service, the Agent Framework `MemoryContextProvider` (deprecated, to be removed after 31 December 2026) and PlugMem. A fifth, MemMA, has code but no license. None can be used as it is in our situation, because each needs a database, embeddings, an API client or its own store. Most famous names (Mnemis, typeagent-py, AutoGen, Semantic Kernel, Kernel Memory, GraphRAG, LLMLingua, Trace, Agent Lightning) do not optimize agent memories.

### Cited Findings

**Yes: improves existing memories**

- **Azure Cosmos DB Agent Memory Toolkit** (Azure). Folds duplicates, combines overlapping facts, links contradictions, keeps retired facts with a pointer to the survivor. Public preview. Verdict: copy a part. [code] [repository](https://github.com/AzureCosmosDB/AgentMemoryToolkit)
- **TypeAgent memory service** (`ts/packages/memory/service`, TypeScript). Merges generated wiki articles that serve the same purpose, checks that nothing was lost, redirects the old ID, never touches articles edited by a person. Version 0.0.1, not on npm, "sample code". Verdict: copy prompts and rules. [code] [wikiConsolidation.ts](https://github.com/microsoft/TypeAgent/blob/main/ts/packages/memory/service/src/wikiConsolidation.ts), [view-maintenance.md](https://github.com/microsoft/TypeAgent/blob/main/ts/docs/architecture/memory/view-maintenance.md)
- **Microsoft Agent Framework, `MemoryContextProvider`**. Closest file layout to ours: `MEMORY.md` index plus `topics/*.md`. Rewrites each topic file shorter. Deprecated "for removal after December 31, 2026". Its replacement `FileMemoryProvider` "does not automatically extract memories" and has no consolidation. Verdict: take the idea and the prompt. [code] [_memory.py](https://github.com/microsoft/agent-framework/blob/main/python/packages/core/agent_framework/_harness/_memory.py), [CHANGELOG](https://github.com/microsoft/agent-framework/blob/main/python/CHANGELOG.md)
- **PlugMem** (University of Illinois with Microsoft Research; repository is not in the Microsoft organisation). `POST /{graph_id}/consolidate` merges similar facts pairwise by model and deactivates the originals. Needs ChromaDB and embeddings. Verdict: take the prompt at most. [code] [retrieval.py](https://github.com/TIMAN-group/PlugMem/blob/main/plugmem/api/routes/retrieval.py), [memory_graph.py](https://github.com/TIMAN-group/PlugMem/blob/main/plugmem/core/memory_graph.py)
- **Foundry Agent Service memory** (Azure cloud, preview). "The system uses LLMs to merge similar or duplicate topics"; conflicting facts "are resolved"; optional lifetime for entries. Needs Azure chat and embedding deployments; the method is not published. Verdict: not suitable. [docs, updated 2026-12-16] [What is memory](https://learn.microsoft.com/en-us/azure/foundry/agents/concepts/what-is-memory)
- **MemMA** (Penn State, Amazon, Microsoft authors). Asks test questions against the memory, repairs what cannot be answered, then skips, merges or inserts. The repository has no license file. Verdict: idea only. [paper] [arXiv 2603.18718](https://arxiv.org/abs/2603.18718), [code] [repository](https://github.com/ventr1c/memma)
- **`memory-merger` skill** (GitHub, `awesome-copilot`, MIT). A prompt for an agent with file access: moves mature lessons from a Markdown memory file into an instruction file, waits for approval, and demands "Zero knowledge loss", "Minimal redundancy", "Maximum scannability". Not a package. Verdict: take the quality criteria. [code] [SKILL.md](https://github.com/github/awesome-copilot/blob/main/skills/memory-merger/SKILL.md)

**Partly: only at write time, only expiry, or only for one conversation**

- **Memora** (Microsoft Research, MIT, single commit of 2026-06-16, ChromaDB and embeddings, long dependency list with torch). A new entry may update a similar old one; there is no pass over existing entries. The update prompt says only "combines relevant information from both entries". Not suitable. [code] [memory_builder.py](https://github.com/microsoft/Memora/blob/main/src/memora/builder/memory_builder.py), [requirements](https://github.com/microsoft/Memora/blob/main/requirements.txt)
- **KEEL** (Microsoft, MIT, single commit of 2026-10-15). Lessons: only exact duplicates are merged. Skill claims have a life cycle from test evidence: draft, provisional, confirmed, contradicted, retired. Needs a verifier per task, Docker and Azure OpenAI. Idea only. [code] [repair_memory.py](https://github.com/microsoft/KEEL-TTCL26/blob/main/method_runner/repair_memory.py), [paper] [arXiv 2610.34043](https://arxiv.org/abs/2610.34043)
- **GitHub Copilot Memory** (closed service). Facts carry citations to code lines, are checked against the current branch before use, get up and down votes, and expire (default 90 days, 7 to 180 configurable for repository facts; an upvote resets the time). [docs] [Copilot memory](https://docs.github.com/en/copilot/concepts/agents/copilot-memory)
- GitHub considered an offline service to deduplicate and resolve conflicts and decided against it because of engineering complexity and model cost at its scale; it checks citations at the moment of use instead. [blog, 2026-01-15] [GitHub blog](https://blog.github.com/ai-and-ml/github-copilot/building-an-agentic-memory-system-for-github-copilot/)
- **`continual-learning` hook** (`microsoft/skills`, MIT). SQLite store, no model: deletes learnings not seen for 60 days with fewer than 3 hits. Idea only. [code] [learn.sh](https://github.com/microsoft/skills/blob/main/hooks/continual-learning/learn.sh)
- **Semantic Kernel Whiteboard** (.NET, experimental). Rewrites a list of at most 10 entries during one conversation and removes requirements once a decision exists. Not long-term. [code] [WhiteboardProvider.cs](https://github.com/microsoft/semantic-kernel/blob/main/dotnet/src/SemanticKernel.Core/Memory/Whiteboard/WhiteboardProvider.cs)

**No automatic optimization, but a store design close to ours**

- **`amplifier-bundle-memory`** (Microsoft, MIT, 269 commits from 2026-09-06 to 2026-10-31, no tags, not on PyPI). Plain text folder with `MEMORY.md` (200-line cap) and `topics/*.md`; every change is one Git commit with ID, old text, reason and quote; declined suggestions are kept so that they do not return; notes not read for 90 days are reported as unused, with the question whether to keep them. "Nothing is deleted automatically." Verdict: idea for review and undo. [docs] [store.v3.md](https://github.com/microsoft/amplifier-bundle-memory/blob/main/contracts/store.v3.md)
- Its `consolidation.py` (107 lines) makes no model call and no file access: it builds a prompt text and checks the answer, including that quotes are real and that `supersedes` names only known IDs. It extracts new entries from chat turns, it does not clean old ones. [code] [consolidation.py](https://github.com/microsoft/amplifier-bundle-memory/blob/main/src/amplifier_memory/consolidation.py)

**No: stores, retrieves, or does something else**

- **Mnemis** (MIT, last commit 2026-04-14): published code is only the retrieval part; the paper rebuilds its hierarchy periodically and leaves improvement "for future work". [code] [repository](https://github.com/microsoft/Mnemis), [paper] [arXiv 2602.15313](https://arxiv.org/abs/2602.15313)
- **typeagent-py / Structured RAG** (MIT, 0.5.0 of 2026-05-27, "experimental prototype"): extracts, indexes, answers. No merge, dedup or supersede function found in file names, README or changelog. [code] [repository](https://github.com/microsoft/typeagent-py)
- **AutoGen task-centric memory**: stores task and insight pairs, retrieves them, can test and learn new insights; no function that merges or prunes. [code] [task_centric_memory](https://github.com/microsoft/autogen/tree/main/python/packages/autogen-ext/src/autogen_ext/experimental/task_centric_memory). AutoGen was archived on 2026-11-20. [readme] [repository](https://github.com/microsoft/autogen)
- **Semantic Kernel memory**: vector store connectors and samples, apart from the Whiteboard above; the README names Agent Framework as successor. [readme] [repository](https://github.com/microsoft/semantic-kernel)
- **Kernel Memory**: document search service. README: "archived research project". The Microsoft address now redirects to a personal account; last NuGet version is from May 2025. [readme] [repository](https://github.com/dluc/kernel-memory)
- **GraphRAG** (MIT, 3.3.0 of 2026-10-08): indexes documents. One step merges several descriptions of one entity by prompt and tells the model to resolve contradictions. [code] [summarize_descriptions.py](https://github.com/microsoft/graphrag/blob/main/packages/graphrag/graphrag/prompts/index/summarize_descriptions.py). **LazyGraphRAG** is a cheaper way to index and query documents, also not a memory tool; the GraphRAG changelog does not mention it. [code] [CHANGELOG](https://github.com/microsoft/graphrag/blob/main/CHANGELOG.md), [blog] [LazyGraphRAG](https://www.microsoft.com/en-us/research/blog/lazygraphrag/)
- **LLMLingua** (MIT, package 0.2.2 of 2024-04-09): deletes tokens with a small local model, needs torch, and compresses prompts rather than maintaining notes. [readme] [repository](https://github.com/microsoft/LLMLingua)
- **SeCom** (last commit 2025-03) and **ACON** (last commit 2025-10): compress chat history or working context. [readme] [SeCom](https://github.com/microsoft/SeCom), [ACON](https://github.com/microsoft/acon)
- **Trace** (last commit 2025-08): general optimizer for prompts and code from feedback. **Agent Lightning** (1.0.4 of 2026-12-09): reinforcement learning framework with GPU stack. Neither handles memories. [readme] [Trace](https://github.com/microsoft/Trace), [Agent Lightning](https://github.com/microsoft/agent-lightning)
- **STATE-Bench** (MIT): benchmark that can compare memory methods on business tasks, not an optimizer. [readme] [repository](https://github.com/microsoft/STATE-Bench)

**Microsoft papers without published code found**

- "Long-Term Agent Memory through Complementary Curation and Consolidation" (2026-10-29): clusters embeddings, then the model decides merge or delete per cluster. [paper] [arXiv 2610.39790](https://arxiv.org/abs/2610.39790)
- "Human-Inspired Memory Architecture for LLM Agents" (2026-05-08): dedup, forgetting and strength values without a model, but with embeddings. [paper] [arXiv 2605.08538](https://arxiv.org/abs/2605.08538)

### Inferences

- GitHub's cost argument against offline curation is about millions of repositories. For 5 to 300 notes per project it does not apply, but its check "does the cited file or line still exist" is cheap, needs no model for the first step, and is the best Microsoft idea for finding outdated notes.
- Chat compaction in Agent Framework, ACON and LLMLingua is often sold as "memory" but solves another problem.

### Gaps

- GitHub's search looks only at names and descriptions and was partly rate-limited, so a project with an unusual name can be missing. Two curated lists of agent memory research name no further Microsoft project. [list](https://github.com/tfatykhov/awesome-agent-memory)
- Two official pages disagree on Copilot expiry: 90 days since creation or last upvote in the [GitHub docs](https://docs.github.com/en/copilot/concepts/agents/copilot-memory), 28 unused days in the [VS Code docs](https://code.visualstudio.com/docs/agents/memory).
- How Foundry merges and resolves conflicts is not documented.

## 3. The best candidates in detail: model call, storage, size, license, activity, security

### Takeaway

Best fit is the Cosmos toolkit's logic: its combine step already accepts any function `call(prompt, inputs) -> answer`, and its rules are the most careful. TypeAgent adds the best "was anything lost" prompt and the redirect idea for our `[[links]]`. As whole packages both fail our requirements (Azure or OpenAI client, own store), so the way is copying, not installing.

### Cited Findings

**A. Azure Cosmos DB Agent Memory Toolkit. Verdict: COPY A PART (first choice)**

- Provider and license: Azure Cosmos DB team; MIT, "Copyright (c) Microsoft Corporation", read in the file. [code] [LICENSE](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/LICENSE)
- Version: 0.4.1b1 of 2026-12-05, public preview, Python 3.11+, wheel about 328 KB plus Azure, OpenAI, aiohttp, tiktoken, pydantic, prompty, jinja2. 47 commits since 2026-03-25. [PyPI](https://pypi.org/project/azure-cosmos-agent-memory/)
- What it does: (1) takes facts written since the last pass, default 50, at most 500; (2) finds up to 5 neighbours by embedding similarity of at least 0.85, or 0.65 for combining; (3) one model call labels each neighbour as `same_claim`, `seed_contains_candidate`, `candidate_contains_seed`, `partial_overlap`, `update`, `inconsistent`, `related` or `unrelated`, and lists the details each side would lose; (4) retires a fact only if nothing would be lost and a rule check confirms that numbers, names and negations survive; the survivor keeps its text word for word; (5) combines up to 4 overlapping facts into one text of at most 120 words, checks it with the same prompt, retries once with the missing details, else keeps the originals; (6) only links contradictions. [code] [_dedup.py](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/azure/cosmos/agent_memory/services/_dedup.py), [_combine.py](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/azure/cosmos/agent_memory/services/_combine.py), [_conflicts.py](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/azure/cosmos/agent_memory/services/_conflicts.py)
- Principle in the prompt: "Retiring a memory wrongly destroys information; keeping a duplicate is harmless." [code] [dedup_verify.prompty](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/azure/cosmos/agent_memory/prompts/dedup_verify.prompty)
- Learned from an earlier version: since 0.4.0b1 `reconcile()` "no longer retires a fact because another contradicts it"; the docs say that retiring either side on one model call "misleads answers whenever the call is wrong". [docs] [CHANGELOG](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/CHANGELOG.md), [concepts.md](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/Docs/concepts.md)
- Model call: `run_combine_group(docs, call)` drives a generator that hands out prompt name and inputs and takes the parsed answer back. One call per new fact with neighbours, up to 4 per combined group. [code] [_combine.py](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/azure/cosmos/agent_memory/services/_combine.py)
- Storage: Azure Cosmos DB documents with vectors; retired facts stay with `superseded_by`. [docs] [concepts.md](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/Docs/concepts.md)
- Security: no entry in OSV for the package. Prompty had an advisory for reading arbitrary files (2026-07-17); OSV does not list the pinned 2.0.0b3 as affected, and copying the prompt text avoids the dependency. [OSV](https://osv.dev/vulnerability/GHSA-wxhm-2mq7-7697)
- Risks: the negation check knows only English words and the name check only ASCII capitals, so Vietnamese negations and names with accents are not protected by the rule check; made for one-sentence facts, not for notes of 1 to 10 KB; breaking changes in most beta versions. [code] [_dedup.py](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/azure/cosmos/agent_memory/services/_dedup.py)

**B. TypeAgent memory service. Verdict: COPY PROMPTS AND RULES (second choice)**

- Provider and license: Microsoft; MIT, read in the file. TypeScript. Package `@typeagent/memory-service` 0.0.1 exists only inside the repository; npm answers "not found". Repository active (last commit 2026-12-24, consolidation file last changed 2026-11-19). [code] [package.json](https://github.com/microsoft/TypeAgent/blob/main/ts/packages/memory/service/package.json), [LICENSE](https://github.com/microsoft/TypeAgent/blob/main/ts/packages/memory/service/LICENSE)
- What it does: (1) proposes up to 8 similar pages by shared sources and word overlap that works for all alphabets, without embeddings; a pair must cite at least one common source; (2) allows only pages that were generated and never edited by a person; (3) the older page survives; (4) one call decides `samePurpose` or `distinct` and lists up to 12 critical distinctions, a second short call must agree; (5) code, not the model, builds the merged page: unique sections, citations and links are copied word for word, equal sections are dropped; (6) a model check looks for lost or unsupported claims, one repair is allowed, then it stops or asks for review; (7) the survivor is saved first, then the old ID redirects to it, history stays readable. [code] [wikiConsolidation.ts](https://github.com/microsoft/TypeAgent/blob/main/ts/packages/memory/service/src/wikiConsolidation.ts), [wikiAdmission.ts](https://github.com/microsoft/TypeAgent/blob/main/ts/packages/memory/service/src/wikiAdmission.ts), [fileMemoryService.ts](https://github.com/microsoft/TypeAgent/blob/main/ts/packages/memory/service/src/fileMemoryService.ts)
- Also useful: a finished page is reviewed again after 24 hours at the earliest, one page per pass; "Pages that humans have edited are never retired automatically." [docs] [view-maintenance.md](https://github.com/microsoft/TypeAgent/blob/main/ts/docs/architecture/memory/view-maintenance.md)
- Model call: OpenAI chat client with strict JSON schemas from an internal package; not a plain function. [code] [viewSynthesis.ts](https://github.com/microsoft/TypeAgent/blob/main/ts/packages/memory/service/src/viewSynthesis.ts)
- Storage: local folder with private Git history and a search index. Dependencies: seven internal packages plus `isomorphic-git`, `node-diff3`, `proper-lockfile`, `typechat`. [code] [package.json](https://github.com/microsoft/TypeAgent/blob/main/ts/packages/memory/service/package.json)
- Risks: tightly connected code (the 22 source files I downloaded have about 36,800 lines); the team's own status page says real-model quality of merging still has to be checked. [docs] [STATUS.md](https://github.com/microsoft/TypeAgent/blob/main/ts/docs/plans/memory-system/STATUS.md)

**C. SkillOpt-Sleep. Verdict: KEEP WHAT IS ALREADY COPIED, do not switch on memory evolution**

- MIT, Python 3.10+, release 0.2.0 of 2026-07-02, very active. The handoff backend is the only Microsoft code found that hands prompts over as files. No OSV entry. [code] [handoff_backend.py](https://github.com/microsoft/SkillOpt/blob/main/skillopt_sleep/handoff_backend.py), [PyPI](https://pypi.org/project/skillopt/)

**D. Agent Framework `MemoryContextProvider`. Verdict: ONLY THE IDEA**

- MIT; `agent-framework-core` 1.29.0 of 2026-12-18, about 910 KB, Python 3.11+. Deprecated classes. [PyPI](https://pypi.org/project/agent-framework-core/), [CHANGELOG](https://github.com/microsoft/agent-framework/blob/main/python/CHANGELOG.md)
- What it does: at least 5 sessions and 24 hours after the last run, each topic file is sent alone with the prompt "You consolidate one topic memory file into a tighter durable form"; the answer (`summary`, `memories`) overwrites the file and the index is rebuilt (200 lines, 150 characters per line). A bad answer keeps the old file. [code] [_memory.py](https://github.com/microsoft/agent-framework/blob/main/python/packages/core/agent_framework/_harness/_memory.py)
- Missing: no check for lost facts, no backup, no merging across files, no handling of contradictions. File names are reduced to ASCII, which is bad for Vietnamese titles. A separate model client can be plugged in. [code] [_memory.py](https://github.com/microsoft/agent-framework/blob/main/python/packages/core/agent_framework/_harness/_memory.py)

**E. PlugMem. Verdict: PROMPT AS ALTERNATIVE, package not suitable**

- Apache-2.0, last commit 2026-06-26, no releases. The PyPI package named `plugmem` is a different project by another author: do not install it. [code] [repository](https://github.com/TIMAN-group/PlugMem), [PyPI name clash](https://pypi.org/project/plugmem/)
- What it does: pairs with a shared tag and similar embeddings are merged by one prompt with three cases (same fact, same topic, weakly related); the first two deactivate both originals; in a conflict the later one wins; no check afterwards. The model client is a small abstract class, embeddings are required. [code] [retrieving.py](https://github.com/TIMAN-group/PlugMem/blob/main/plugmem/prompts/retrieving.py), [memory_graph.py](https://github.com/TIMAN-group/PlugMem/blob/main/plugmem/core/memory_graph.py)

### Inferences

- Requirement check for the first two as whole packages: own model function partly (A) / no (B); files as only truth no / no; permissive license yes / yes; light no / no; usable release beta / none. Copied parts of A meet the first four; the fifth, upkeep, then falls on us.
- In our app the embedding search can be replaced by the `bm25_pool` already shipped. The thresholds 0.85 and 0.65 are for embeddings and mean nothing for BM25; take the top 5 neighbours and let the model call decide, as the toolkit says no similarity alone is safe.
- For notes of several KB the "seed against 5 candidates" prompt can reach about 60 KB. Comparing sections or bullet points instead of whole notes keeps prompts small and fits the "one claim" design better.

### Gaps

- Wheel sizes are of the packages themselves; the full installed size with dependencies was not measured.
- Whether signed-in command-line clients keep to the JSON answer format without a forced schema was not tested; a parser with one retry is needed.

## 4. What evidence is there that this makes memories better?

### Takeaway

Microsoft's own numbers say: careful merging keeps answer quality about equal and makes the store smaller; strong summarizing or merging destroys quality. No Microsoft source shows that cleaning alone makes agents clearly better. The larger gains come from adding or repairing knowledge with a test. All numbers below were measured by the authors themselves.

### Cited Findings

- Dedup against summarizing, LongMemEval-S: raw memories 78.4, dedup only 76.8 (confidence intervals overlap), aggressive cluster merging 48.4. The authors conclude that "consolidation should deduplicate, not summarize". On VS Code issues, dedup kept 97.2 % precision with a 58 % smaller store. [paper] [arXiv 2605.08538](https://arxiv.org/abs/2605.08538)
- Offline consolidation on LoCoMo: store 16.3 % smaller, score 0.902 to 0.892 with gpt-4.1-mini and 0.835 to 0.823 with gpt-4o-mini. The most aggressive setting made it 30.9 % smaller and cost 2.6 points. [paper] [arXiv 2610.39790](https://arxiv.org/abs/2610.39790)
- PlugMem merging on a HotpotQA subset: exact match 61.0 to 63.0 or 62.0, F1 74.4 to 74.0 or 74.7. The authors call it normal fluctuation. Nodes fell by 5 % in one setting. [paper] [arXiv 2603.03296](https://arxiv.org/abs/2603.03296)
- Memora update at write time on LoCoMo: 0.795 without, 0.801 with a strict threshold, 0.799 with a loose one that changed 68 % of the entries. [paper] [arXiv 2602.03315](https://arxiv.org/abs/2602.03315)
- MemMA test-and-repair loop: accuracy falls from 84.87 to 73.68 without it; 59 of 64 found gaps were closed. [paper] [arXiv 2603.18718](https://arxiv.org/abs/2603.18718)
- KEEL on 166 SkillFlow tasks with Claude Opus 4.6: 44.0 % without knowledge, 53.6 % with the benchmark's default method, 65.7 % with KEEL. This is learning with a verifier, not cleaning. [paper] [arXiv 2610.34043](https://arxiv.org/abs/2610.34043)
- SkillOpt-Sleep, skills only: without the gate one test fell from 0.554 to 0.026, with the gate it did not fall; in an 18-cell grid the average gain was +0.53 points with recall. Single seed. [readme] [RESULTS.md](https://github.com/microsoft/SkillOpt/blob/main/docs/sleep/RESULTS.md)
- Copilot Memory: pull request merge rate 90 % with memories against 83 % without. This is the value of having checked memories, not of optimizing them. [blog] [GitHub blog](https://blog.github.com/ai-and-ml/github-copilot/building-an-agentic-memory-system-for-github-copilot/)
- Foundry: about 5 % better on STATE-Bench and Tau-Bench with procedural memory switched on; not about consolidation. [blog] [Foundry blog](https://devblogs.microsoft.com/foundry/memory-build2026/)
- Agent Memory Toolkit: no benchmark in README, changelog, concept page or repository. TypeAgent: the status page lists quality checks as still open. [docs] [concepts.md](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/Docs/concepts.md), [STATUS.md](https://github.com/microsoft/TypeAgent/blob/main/ts/docs/plans/memory-system/STATUS.md)

### Inferences

- The honest promise for our app is "smaller, without doubles, contradictions visible, nothing lost", not "smarter agent".
- The gate should measure loss: ask questions that the old notes answer and see whether the new notes still answer them (MemMA), plus the rule check for numbers, names and negations (toolkit).
- Shortening the index matters more for Claude Code than in these studies, because only the first 200 lines or 25 KB of `MEMORY.md` are loaded. No Microsoft study measures this case.

### Gaps

- No study uses Markdown notes of coding agents in the Claude Code format, Vietnamese text, or notes of 1 to 10 KB.
- No independent measurement by third parties was found for any of these projects.

## 5. Which single modules or prompts could be copied on their own?

### Takeaway

Copy the pure logic and two prompts of the Agent Memory Toolkit (about 1,250 lines plus 128 prompt lines, MIT), leave out all database parts, and add TypeAgent's preservation prompt. The existing `skillopt_sleep` handoff can carry the calls. Everything else is worth reading, not copying.

### Cited Findings

- **[`dedup_verify.prompty`](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/azure/cosmos/agent_memory/prompts/dedup_verify.prompty)** (81 lines) and **[`combine_memories.prompty`](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/azure/cosmos/agent_memory/prompts/combine_memories.prompty)** (47 lines). Plain text with two placeholders each; answer is JSON. Both treat the notes as untrusted data and forbid writing secrets. [code]
- **[`_dedup.py`](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/azure/cosmos/agent_memory/services/_dedup.py)** (521 lines): take `verify_inputs`, `parse_verdicts`, `specifics_preserved`, `may_retire`, `preferred_survivor`, `plan_folds`, `survivor_patch`. Leave out cursor and query functions. [code]
- **[`_combine.py`](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/azure/cosmos/agent_memory/services/_combine.py)** (387 lines): take `plan_combine_groups`, `combine_group`, `check_gaps`, `kept_specifics`, `run_combine_group`. [code]
- **[`_conflicts.py`](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/azure/cosmos/agent_memory/services/_conflicts.py)** (343 lines): take only `ConflictPair` and `conflict_pairs`. [code]
- Small helpers these need: `json_text`, `is_real_number` and `is_retryable_llm_error` in [`_pipeline_helpers.py`](https://github.com/AzureCosmosDB/AgentMemoryToolkit/blob/main/azure/cosmos/agent_memory/services/_pipeline_helpers.py), plus `one_line`, `compute_content_hash` and a few constants. `json_text` prevents a note from forging a new prompt message. [code]
- **`wikiPreservationRules`** and **`consolidationOutputRules`** (TypeAgent, MIT): prompt texts that search for any prior claim or limitation that is missing in the new text, and that keep "decided" apart from "proposed". Take the text, not the TypeScript types around it. [code] [viewEditorial.ts](https://github.com/microsoft/TypeAgent/blob/main/ts/packages/memory/service/src/viewEditorial.ts), [wikiConsolidation.ts](https://github.com/microsoft/TypeAgent/blob/main/ts/packages/memory/service/src/wikiConsolidation.ts)
- Merge rule to rebuild, about one page of code: copy unique sections word for word, drop equal ones, keep a table "old section to new section", then redirect the old ID; redirect chains are limited to 16. [code] [wikiConsolidation.ts](https://github.com/microsoft/TypeAgent/blob/main/ts/packages/memory/service/src/wikiConsolidation.ts)
- **`DEFAULT_MEMORY_CONSOLIDATION_PROMPT`** (Agent Framework, MIT): short prompt to tighten one topic file; use only together with a loss check. Copy it before the class is removed. [code] [_memory.py](https://github.com/microsoft/agent-framework/blob/main/python/packages/core/agent_framework/_harness/_memory.py)
- **`GetNewSemanticPrompt`** (PlugMem, Apache-2.0, needs the license notice): useful third case "weakly related, do not merge"; weaker than the toolkit because the later note always wins. [code] [retrieving.py](https://github.com/TIMAN-group/PlugMem/blob/main/plugmem/prompts/retrieving.py)
- **`rewrite_skill.md`** (SkillOpt, MIT): "Prefer consolidation and clarity over making the document longer"; made for skills, usable as a start for rewriting one long note. [code] [prompts folder](https://github.com/microsoft/SkillOpt/tree/main/skillopt/prompts)
- Not advised: GraphRAG's `SUMMARIZE_PROMPT` tells the model to resolve contradictions silently and return one summary. [code] [summarize_descriptions.py](https://github.com/microsoft/graphrag/blob/main/packages/graphrag/graphrag/prompts/index/summarize_descriptions.py)

### Inferences

A possible chain from these parts, each step visible to the user and reversible:

1. Find similar notes with `bm25_pool`; check without a model whether files, paths and links named in a note still exist (idea from Copilot).
2. Label the pairs with `dedup_verify`, sent through the existing handoff.
3. Fold true duplicates, combine small overlaps, only mark contradictions and ask the user.
4. Check the result with the rule check, the preservation prompt, and a few questions that the old notes answered.
5. Show the change as a diff; on accept, save a backup or Git commit with the reason, fix `[[links]]` to the surviving note, rebuild the index.
6. Never change a note by itself that a person edited; remember declined proposals.

Needed changes when copying: negation words and names for Vietnamese and other languages (`_NEGATION`, `_NAME`), the limit of 120 words, and the wording "about a user" in the prompts, which should become "about a project or its user".

### Gaps

- The copied functions were read, not executed. Their unit tests exist upstream and could be copied too, but were not reviewed.
- How well the prompts work with Vietnamese notes is unknown and needs a small test set of our own.
