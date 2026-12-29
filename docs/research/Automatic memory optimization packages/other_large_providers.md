# Automatic memory optimization: packages, SDKs and research code from large providers (without Microsoft)

State of the research: 2026-12-29. Nothing was installed or run; source files were only read.

**How sure each statement is:** [S] read in source code, license file or package metadata. [P] read in a paper. [D] official documentation. [R] README only. [B] blog, press or vendor page only. [Z] only a search-result summary, because the page could not be read.

**"Our case"** means: Markdown notes of Claude Code, Codex CLI and OpenCode on the user's computer; a model that can only be reached as "prompt text in, answer text out" through a signed-in command-line client; no keys, no embeddings, no server, no PyTorch; every change reviewable and reversible.

**Verdict words:** use as it is / copy a part / take only the idea / not suitable.

**Links:** tested on 2026-12-29, except those to snowflake.com and npmjs.com, which refuse automated reading. The npm facts were read from registry.npmjs.org instead. The PyPI link for DeerFlow answers "404" on purpose: it shows that no package exists there.

## 1. Which companies publish code that OPTIMIZES existing memories, and which only store and retrieve them?

### Takeaway

None of the roughly 30 offers checked can be used as it is in our case. Alibaba, Anthropic, Huawei (openJiuwen), IBM, ByteDance, OpenAI, Xiaomi and Tencent publish readable code or prompts that really change existing memories; Google, AWS, Databricks, Snowflake, Cloudflare and Salesforce do it only inside their cloud, and NVIDIA, MongoDB and the local parts of Google ADK and AWS Strands only store and retrieve.

### Cited Findings

#### Overview

| Candidate (provider) | Does it change existing memories? | Model access | Storage | License | Latest version | Verdict |
|---|---|---|---|---|---|---|
| [Qwen Code "dream"](https://github.com/QwenLM/qwen-code) (Alibaba) | Yes: merge, split, shorten, correct, archive | Own agent with file tools | Markdown, same note format as Claude Code | Apache-2.0 | 0.34.0, 2026-12-29 | **Copy a part** |
| [Cookbook "Dreaming with a dynamic workflow"](https://github.com/anthropics/claude-cookbooks/blob/main/managed_agents/CMA_dreaming_with_a_dynamic_workflow.ipynb) (Anthropic) | Yes: merge, relink, mark conflicts, retire | Cloud agents with file tools; the prompt is portable | Markdown with frontmatter and `[[links]]` | MIT | 2026-11-02 | **Copy a part** |
| [JiuwenMemory](https://pypi.org/project/JiuwenMemory/) (Huawei, openJiuwen) | Yes: duplicates, conflicts, archive, as a plan | Text in, text out; own class can be registered | SQLite / key-value | Apache-2.0 | 0.2.2, 2026-12-04 | **Copy a part** |
| [altk-evolve](https://github.com/AgentToolkit/altk-evolve) (IBM) | Yes: merge near-duplicates, retention by age and use | Text call through LiteLLM; embeddings for grouping | Own store; the plugin uses Markdown | Apache-2.0 | 1.10.0, 2026-11-20 | **Copy a part** |
| [openJiuwen agent-core "auto-dream"](https://github.com/openJiuwen-ai/agent-core/blob/develop/openjiuwen/agent_evolving/ttse/dream.py) (Huawei) | Yes: prune, merge, rewrite rules | Text-only path without embeddings | JSON | Apache-2.0 | 0.1.23.post1, 2026-12-22 | **Copy a part** |
| [DeerFlow memory](https://github.com/bytedance/deer-flow) (ByteDance) | Yes: review of old facts (on), merging (off) | Text prompt through LangChain | `memory.json` | MIT | 2.2.0, 2026-10-29 | **Copy a part** |
| [Cookbook `consolidate_memory`](https://github.com/openai/openai-cookbook/blob/01c41eeb5a83c87ec4202f9373a31902069c3e23/examples/agents_sdk/context_personalization.ipynb), older revision (OpenAI) | Yes: old notes + new notes become one list | One text call | JSON in memory | MIT | Removed from the main branch 2026-12-23 | **Copy a part** |
| [Agents SDK sandbox memory](https://openai.github.io/openai-agents-python/sandbox/memory/) (OpenAI) | Yes: rebuilds the notebook from raw memories | OpenAI API, sandbox agent | Markdown | MIT | 0.30.0, 2026-12-24 | **Copy a part** (rules) |
| [ReMe](https://github.com/agentscope-ai/ReMe) (Alibaba) | Yes, but only when new evidence arrives | Agent loop with tools | Own Markdown workspace | Apache-2.0 | 0.5.0, 2026-12-29 | **Copy a part** (rules) |
| [claude-md-management](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/claude-md-management) (Anthropic) | Audits and edits `CLAUDE.md` | Skill inside Claude Code | Markdown | Apache-2.0 | 1.0.0 | **Copy a part** (rubric) |
| [MiMo Code "dream"](https://github.com/XiaomiMiMo/MiMo-Code) (Xiaomi) | Yes: one `MEMORY.md` per project | Own agent with Bash and SQLite | Markdown | MIT **plus use restrictions** | 0.1.18 | Take only the idea |
| [agent-memory-daemon](https://github.com/tverney/agent-memory-daemon) (one developer, shown on an AWS community page) | Yes: merge, update, delete, index | Backend class; includes a command-line client backend | Markdown, same note format | MIT | 2.8.0, 2026-10-10 | Take only the idea (can lose notes) |
| [TencentDB-Agent-Memory](https://github.com/TencentCloud/TencentDB-Agent-Memory) (Tencent) | New against old; merges scene files | Runner interface returning text | SQLite and files | MIT | npm 1.0.3, 2026-09-22 | Take only the idea |
| [Youtu-Agent](https://github.com/Tencent/youtu-agent) (Tencent) | Experience list, from scored runs | Text prompts | Own files / database | MIT | not checked | Take only the idea |
| [OpenViking](https://github.com/volcengine/OpenViking) (ByteDance / Volcengine) | Yes: `ov compile memory` | Server with agent loop | Own context database | **AGPL-3.0** | 0.6.0, 2026-12-24 | Take only the idea |
| [Dreams API](https://platform.claude.com/docs/en/managed-agents/dreams) (Anthropic) | Yes | API key | Cloud store | Closed | Research preview | Not suitable |
| [Memory Bank](https://docs.cloud.google.com/gemini-enterprise-agent-platform/scale/memory-bank) (Google) | New against old | Cloud | Cloud | Closed | Cloud only | Take only the idea |
| [Always-on memory agent](https://github.com/GoogleCloudPlatform/generative-ai/tree/main/gemini/agents/always-on-memory-agent) (Google) | No: adds insights, never edits | Gemini key | SQLite | Apache-2.0 | Sample | Take only the idea |
| [ADK](https://github.com/google/adk-python), [ReasoningBank](https://github.com/google-research/reasoning-bank) (Google) | No | Model API / embeddings | Memory, JSONL | Apache-2.0 | ADK 2.17.1, 2026-12-17 | Not suitable |
| [AgentCore Memory](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory-system-prompt.html) (AWS) | New against old | Cloud | Cloud | Closed; prompts printed in the docs | Cloud only | Take only the idea |
| [Strands Agents](https://github.com/strands-agents/harness-sdk) (AWS) | No | Model API | Markdown files possible | Apache-2.0 | 1.71.0, 2026-12-23 | Not suitable |
| [MemCurrent](https://www.databricks.com/blog/memcurrent-designing-persistent-memory-production-agents) (Databricks) | Yes | Cloud | Cloud database | Closed | Cloud only | Take only the idea |
| [MLflow MemAlign](https://github.com/mlflow/mlflow/tree/master/mlflow/genai/judges/optimizers/memalign) (Databricks) | No: only adds guidelines | DSPy and embeddings | MLflow | Apache-2.0 | 3.19.0, 2026-12-21 | Not suitable |
| [agent-memory-server](https://github.com/redis/agent-memory-server) (Redis) | Yes, but **deprecated** | Server, embeddings | Redis | Apache-2.0 | 0.15.2, 2026-04-10 | Not suitable |
| [neo4j-agent-memory](https://github.com/neo4j-labs/agent-memory) (Neo4j Labs) | Yes, without a model | Embeddings | Neo4j | Apache-2.0 | 0.9.0, 2026-12-16 | Take only the idea |
| [NeMo Agent Toolkit](https://docs.nvidia.com/nemo/agent-toolkit/1.9/build-workflows/memory.html), NeMo Curator (NVIDIA) | No | Through Mem0, Zep, MemMachine, Redis | Outside services | Apache-2.0 | 1.10.0, 2026-12-08 | Not suitable |
| [oracleagentmemory](https://pypi.org/project/oracleagentmemory/) (Oracle) | Cannot be checked (compiled only) | LiteLLM | Oracle Database | Apache-2.0 or UPL-1.0 | 26.11.0, 2026-12-09 | Not suitable |
| [Self-Improving Memory](https://facebookresearch.github.io/RAM/blogs/self_improving_memory/) (Meta FAIR) | No: improves the memory instructions | Not published | Not published | No code | Announced only | Take only the idea |
| ArcticMem (Snowflake), Atlas Agent Engine (MongoDB), Agentforce Memory (Salesforce), Agent Memory (Cloudflare) | Partly, in the cloud | Cloud | Cloud | Closed | Cloud or preview | Not suitable |

The six candidates with the most useful code (Qwen Code, Anthropic's cookbook, JiuwenMemory, altk-evolve, openJiuwen agent-core, DeerFlow) have their full record in section 2. The records of all others follow here.

#### OpenAI: cookbook function `consolidate_memory` (older revision)

- **License, version, language, size:** MIT, copyright 2025 OpenAI [S: [LICENSE](https://github.com/openai/openai-cookbook/blob/main/LICENSE)]. Python in a notebook; the function is one cell of 3,459 characters. It was on the main branch from 2026-01-08 and was replaced on 2026-12-23 by an example without any consolidation [S: [commit 563ea1c](https://github.com/openai/openai-cookbook/commit/563ea1c76a0f63c46ff63273b948eef8904bfba7), [current page](https://developers.openai.com/cookbook/examples/agents_sdk/context_personalization)]. The old text is still available in the history of the repository under the same license.
- **What it does:** one prompt receives `GLOBAL_NOTES` (existing) and `SESSION_NOTES` (new) as JSON and returns the whole new list. Rules: keep only durable facts, drop facts that belong to one session, remove exact and near duplicates, on a conflict keep the newest `last_update_date`, one sentence per note, "Do NOT invent new facts" [S: [notebook, step 8](https://github.com/openai/openai-cookbook/blob/01c41eeb5a83c87ec4202f9373a31902069c3e23/examples/agents_sdk/context_personalization.ipynb)].
- **Model call:** exactly one text call (`client.responses.create(model, input=prompt)`, then `output_text`), so replacing it with an own function is trivial [S: same notebook].
- **Safety:** if the answer is not a JSON list, the code only appends the new notes. A valid but too short list overwrites everything without a check [S: same notebook].
- **Useful text around it:** it calls consolidation "the most sensitive and error-prone stage" and lists three failure types (losing information by pruning too hard, promoting noise, adding contradictions) and three checks: deduplication quality, conflict resolution, non-invention [S: same notebook].
- **Evidence:** none published. **Risk:** no longer maintained. **Verdict: copy a part** (prompt rules and the three checks), because it is the only official text-in, text-out consolidation prompt from OpenAI.

#### OpenAI: Agents SDK sandbox memory

- **License, version, language, size:** MIT; [openai-agents 0.30.0](https://pypi.org/project/openai-agents/), 2026-12-24, 1.4 MB, Python [S].
- **What it does:** a second phase runs a sandbox agent with a consolidation prompt of 817 lines (46.6 KB). It reads raw memories, session summaries and the existing `MEMORY.md`, `memory_summary.md` and `skills/`, and rewrites them. By default the newest 256 raw memories are used [S: [phase_two.py](https://github.com/openai/openai-agents-python/blob/main/src/agents/sandbox/memory/phase_two.py), [prompt](https://github.com/openai/openai-agents-python/blob/main/src/agents/sandbox/memory/prompts/memory_consolidation_prompt.md)].
- **Rules worth taking:** "Minimize churn in incremental mode"; keep the user's own phrase instead of paraphrasing; "When in doubt, preserve boundaries"; if evidence conflicts, "preserve the uncertainty explicitly"; doing nothing is preferred over small cosmetic changes; a last pass checks duplicates, old blocks, existing references and order [S: same prompt].
- **Model call and storage:** OpenAI API and sandbox tools are needed; Markdown files; no backup step was found in its storage and manager code [S].
- **Evidence:** none published for consolidation. **Verdict: copy a part** (rules and the final-pass checklist). The layout is the same as the Codex CLI notebook, so the rules fit Codex notes well; the program itself needs a key and tools.

#### Alibaba: ReMe (and QwenPaw, which uses it)

- **License, version, language, size:** Apache-2.0 [S: [LICENSE](https://github.com/agentscope-ai/ReMe/blob/main/LICENSE)]; [reme-ai 0.5.0](https://pypi.org/project/reme-ai/), 2026-12-29, Python 3.11+, 344 KB plus FastAPI, FastMCP and a Rust engine of about 4.4 MB; 90 releases [S]. The README asks for Linux or macOS [R: [README](https://github.com/agentscope-ai/ReMe)].
- **What it does in version 0.5:** a local service with its own `.reme` Markdown workspace. Its agents (`auto_memory`, `auto_project`, `auto_dream`) run only when new conversation turns arrive; there is no pass that only cleans old notes, and no quality check [S: [repository](https://github.com/agentscope-ai/ReMe)].
- **What version 0.4.2.3 did:** every night it extracted at most five units from daily notes and let an agent choose exactly one action per unit: `CREATE`, `CORROBORATE`, `REFINE` or `CORRECT`; contradictions were written into the note with a link to the evidence [S: [reme-ai 0.4.2.3](https://pypi.org/project/reme-ai/0.4.2.3/)]. Alibaba's desktop assistant QwenPaw still documents this pipeline and says that Auto-Dream never rewrites the daily notes or `MEMORY.md` [D: [QwenPaw docs](https://github.com/agentscope-ai/QwenPaw/blob/HEAD/website/public/docs/memory-evolving-and-proactive.en.md)].
- **Best part:** the 60-line skill `reme-record` with the section "Merge without losing evidence": read all candidates in full, check incoming links, save the kept material and repair links first, read it back, delete the redundant note in a separate step; "Age, silence or an inaccessible source alone cannot justify deletion" [S: [SKILL.md](https://github.com/agentscope-ai/ReMe/blob/main/reme/builtin/skills/reme-record/SKILL.md)].
- **Model call:** agent loop with tools through `codex`, `claude_code` or `agentscope` wrappers; not text only [S].
- **Risks:** very fast changes (0.4 and 0.5 work differently). No known vulnerability for `reme-ai` in [OSV](https://osv.dev/list?ecosystem=PyPI&q=reme-ai); the sister project AgentScope has [many](https://osv.dev/list?ecosystem=PyPI&q=agentscope) [S].
- **Verdict: copy a part** (merge rules, four actions). The package needs a service, an agent loop and its own folder.

#### Xiaomi: MiMo Code "dream"

- **License, version, language:** the LICENSE file is MIT (Xiaomi Corporation 2026, opencode 2025) [S: [LICENSE](https://github.com/XiaomiMiMo/MiMo-Code/blob/main/LICENSE)], but a second file forbids several uses of the program "or any derivatives thereof", for example military use [S: [USE_RESTRICTIONS.md](https://github.com/XiaomiMiMo/MiMo-Code/blob/main/USE_RESTRICTIONS.md)]. Version 0.1.18 in the package file; TypeScript; a fork of OpenCode.
- **What it does:** a 154-line prompt lets an agent orient itself, gather candidates from checkpoints and notes, **verify each fact against the raw session database**, then merge duplicates, turn relative dates into absolute dates, remove contradicted entries, keep each entry to 1–3 lines with its session id, keep `MEMORY.md` below 200 lines and 10 KB, check mentioned paths, and mark claims that cannot be checked as `[unverified]` [S: [dream.txt](https://github.com/XiaomiMiMo/MiMo-Code/blob/main/packages/cli/src/agent/prompt/dream.txt)].
- **Contradiction:** the vendor's article says the trigger is "every 7 days" [B: [article, 2026-06-10](https://mimo.xiaomi.com/blog/mimo-code-long-horizon)]; in the code automatic runs start only if `dream.auto` is set to true, and memory itself is off by default [S: [auto-dream.ts](https://github.com/XiaomiMiMo/MiMo-Code/blob/main/packages/cli/src/session/auto-dream.ts), README].
- **Model call and storage:** own agent with Bash and SQLite; Markdown files. No backup or manifest was found. **Evidence:** no memory-specific measurement in the vendor's article.
- **Verdict: take only the idea** (check against raw sessions, `[unverified]` mark), because of the extra use restrictions and the agent loop.

#### Anthropic: Dreams API, engineering article, memory tool, `claude-md-management`

- **Dreams API:** research preview with access on request, only on the Claude API, with beta headers and an API key. Input: one memory store and 1–100 sessions. Output: a **new, separate** store: "The input store is never modified, so you can review the output and discard it" [D: [docs](https://platform.claude.com/docs/en/managed-agents/dreams)]. **Verdict: not suitable** (cloud, key, preview). The idea "write the result beside the original, then let the user decide" is exactly what our case needs.
- **Engineering article "The components of agent memory"** (2026-11-06): explains dreaming and its limits and gives measured examples, but no prompts [B: [article](https://www.anthropic.com/engineering/components-of-agent-memory)]. Numbers are in section 3.
- **Memory tool:** the cookbook helper only carries out file commands of the model; it contains no merging or cleaning step [S: [memory_tool.py](https://github.com/anthropics/claude-cookbooks/blob/main/tool_use/memory_tool.py)]. Store and retrieve only.
- **`claude-md-management` 1.0.0** (Apache-2.0): finds all `CLAUDE.md` files, scores each with a 100-point rubric (commands 20, architecture 20, non-obvious patterns 15, conciseness 15, currency 15, actionability 15; grades A–F), must "output the quality report BEFORE making any updates", then shows each change as a diff with a reason and waits for approval [S: [SKILL.md](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/claude-md-management/skills/claude-md-improver/SKILL.md), [quality-criteria.md](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/claude-md-management/skills/claude-md-improver/references/quality-criteria.md)]. It does not merge notes. No measurement published. **Verdict: copy a part** (rubric as a score before and after, "diff + why" format); also fits `AGENTS.md`.
- **`memory-management` skill** in `knowledge-work-plugins` (Apache-2.0): describes a small hot file plus a folder with details; no cleaning step [S: [SKILL.md](https://github.com/anthropics/knowledge-work-plugins/blob/main/productivity/skills/memory-management/SKILL.md)].

#### One developer, not an AWS product: agent-memory-daemon

- **License, version, language, size:** MIT, copyright 2026 Thiago Verney; [npm 2.8.0](https://www.npmjs.com/package/agent-memory-daemon), 2026-10-10, TypeScript, 171 KB unpacked, 14 versions, 3 dependencies (AWS Bedrock client, `smol-toml`, `yaml`) [S]. It was presented on an [AWS community page](https://builder.aws.com/content/3C29ijZpMg6xOxI9Rddl73OMaCX/memory-consolidation-daemon-for-ai-agents-with-bedrock) [B]. It is listed because it is the closest complete program to our case.
- **What it does:** same note format as Claude Code (`name`, `description`, `type`, one file per note, `MEMORY.md` with at most 200 lines and 25 KB). It splits the notes into batches, sends one self-contained text prompt per batch, gets back JSON `{"operations":[{"op":"create|update|delete","path":…,"content":…}],"reasoning":…}`, checks file names and frontmatter, writes the files and rebuilds the index [S: [consolidationEngine.ts](https://github.com/tverney/agent-memory-daemon/blob/main/src/consolidation/consolidationEngine.ts), [promptBuilder.ts](https://github.com/tverney/agent-memory-daemon/blob/main/src/consolidation/promptBuilder.ts)].
- **Model call:** a small backend interface; one backend starts a signed-in command-line client (`kiro-cli chat --no-interactive`) and cuts the JSON out of its output, so the "client as model" pattern of our case is proven there [S: [kiroBackend.ts](https://github.com/tverney/agent-memory-daemon/blob/main/src/llm/kiroBackend.ts)].
- **Ways it can lose notes, found in the code** [S: consolidationEngine.ts, promptBuilder.ts, [memoryScanner.ts](https://github.com/tverney/agent-memory-daemon/blob/main/src/memory/memoryScanner.ts), [indexManager.ts](https://github.com/tverney/agent-memory-daemon/blob/main/src/memory/indexManager.ts)]:
  - No backup and no undo.
  - Each note is cut in the prompt, although the prompt says "Full content"; an `update` then replaces the whole file, so the end of a long note can disappear. The default limit in the code is 2,000 characters ([config.ts](https://github.com/tverney/agent-memory-daemon/blob/main/src/config.ts)); the README says 4,000. Our notes have 1–10 KB, so many would be affected.
  - A last "orphan sweep" deletes every `.md` file that is not in the rebuilt index. That index holds the readable old index lines, the changed files and at most the 200 newest files with readable frontmatter. A note without frontmatter that the index does not list is deleted without any decision of the model.
  - `MEMORY.md` is rebuilt only from lines of the form `- [Title](file.md) — text`; headings and other text are lost.
  - The dry run logs only the action, path and length, not the content.
- **Evidence:** none. **Verdict: take only the idea** (backend interface, batch planning); do not take its apply step.

#### Tencent: TencentDB-Agent-Memory and Youtu-Agent

- **TencentDB-Agent-Memory:** MIT; TypeScript; [npm 1.0.3](https://www.npmjs.com/package/@tencentdb-agent-memory/memory-tencentdb), 2026-09-22, 3.8 MB unpacked, 23 dependencies, needs Node 22.16+ and SQLite with a vector extension [S]. Version numbers contradict each other: the archive of the main branch says 0.3.6 (2026-05-27) [S], a search summary mentions GitHub releases 2.0.x [Z].
- **What it does:** new facts are compared with the five most similar old ones and stored, updated, skipped or merged in one text call; the prompt is Chinese [S: [l1-dedup.ts](https://github.com/TencentCloud/TencentDB-Agent-Memory/blob/main/src/core/prompts/l1-dedup.ts)]. Markdown "scene" files (at most 15) are merged by an agent with file tools; the code makes a backup first (keeps 10) and restores it if the model fails [S: [repository](https://github.com/TencentCloud/TencentDB-Agent-Memory)]. A clean-up refuses to run if more than 80% of the entries would be deleted [S].
- **Model call:** `LLMRunner.run(params): Promise<string>`, with tools switched off for the text step, so an own runner is possible [S]. **Evidence:** vendor numbers only (PersonaMem 48% to 76% against OpenClaw) [R]. **Risk:** the scene prompt asks for inferred "implicit signals", which can add invented facts [S]. **Verdict: take only the idea** (backup before, restore on failure, stop when too much would be deleted).
- **Youtu-Agent "training-free GRPO":** MIT [S]. Several runs of the same task are scored, compared, and turned into add, update, delete or merge operations on a list of short experiences [S: [experience_updater.py](https://github.com/Tencent/youtu-agent/blob/main/utu/practice/experience_updater.py)]. It needs tasks with a score, which notes do not have. **Verdict: take only the idea.**

#### ByteDance / Volcengine: OpenViking

- **License, version, size:** the core is AGPL-3.0; only the SDK, the command-line program and most examples are Apache-2.0 [S: [LICENSING.md](https://github.com/volcengine/OpenViking/blob/main/LICENSING.md)]. [openviking 0.6.0](https://pypi.org/project/openviking/), 2026-12-24, 62 MB [S].
- **What it does:** `ov compile memory` "deduplicates, merges, splits, and compacts existing memories in place" inside the server. If one change lies outside the chosen folder, the whole batch is rejected before anything is written. The task returns lists of added, updated and deleted files, and the documentation advises a snapshot before large runs [D: [memory-consolidation.md](https://github.com/volcengine/OpenViking/blob/main/docs/en/features/memory-consolidation.md)]. The agent must read a file before it may change it and gives all changes in one final answer [S: [repository](https://github.com/volcengine/OpenViking), `consolidation_context_provider.py`]. Its merge policy: similarity only finds candidates; merge only if both notes are about the same thing; account for every single fact before deleting; never drop facts to reach a size target [S: [merge_policy.py](https://github.com/volcengine/OpenViking/blob/main/openviking/session/memory/merge_policy.py)].
- **Risks:** known vulnerabilities, among them a path traversal ([CVE-2026-28518](https://osv.dev/vulnerability/GHSA-rpqr-j937-6qr9)) for which OSV lists no fixed version [S]. **Verdict: take only the idea**, because AGPL text or code must not be copied into a permissively licensed app.

#### Google

- **ADK:** Apache-2.0, [2.17.1](https://pypi.org/project/google-adk/), 2026-12-17. The local memory services only store and search; consolidation is only a switch that is passed to the cloud service [S: [repository](https://github.com/google/adk-python)]. Known problem: [CVE-2026-4810](https://osv.dev/vulnerability/GHSA-rg7c-g689-fr3x), fixed in 1.28.1. **Not suitable.**
- **Memory Bank:** cloud only. New facts are compared with existing ones of the same scope and existing entries are updated or deleted; older revisions can be restored [Z: summaries of the [Memory Bank](https://docs.cloud.google.com/gemini-enterprise-agent-platform/scale/memory-bank) and [revisions](https://docs.cloud.google.com/agent-builder/agent-engine/memory-bank/revisions) pages; the pages returned only their navigation]. **Take only the idea** (a revision for every change, rollback).
- **Always-on memory agent:** sample, Apache-2.0. Every 30 minutes it reads up to ten new rows from SQLite and stores a summary, connections and an insight in a second table; it never merges, corrects or deletes the originals [S: [agent.py](https://github.com/GoogleCloudPlatform/generative-ai/blob/main/gemini/agents/always-on-memory-agent/agent.py)]. Needs a Gemini key. **Take only the idea.**
- **ReasoningBank:** research code, Apache-2.0. It appends lessons to a JSONL file and finds them with embeddings; the published code does not merge or remove anything [S: [repository](https://github.com/google-research/reasoning-bank)]. **Not suitable.**
- **Evo-Memory:** the paper says that code will be released [P: [arXiv 2511.20857](https://arxiv.org/abs/2511.20857)]; no repository was found.

#### AWS

- **Strands Agents:** Apache-2.0, [1.71.0](https://pypi.org/project/strands-agents/), 2026-12-23. A file store writes Markdown and extracts facts every five turns; no consolidation code was found [S: [repository](https://github.com/strands-agents/harness-sdk)]. Older versions stored session files unsafely ([GHSA-3w55-933p-8pv5](https://osv.dev/vulnerability/GHSA-3w55-933p-8pv5), fixed in 1.48.0). **Not suitable.**
- **Strands Harness Optimizer:** [0.0.1](https://pypi.org/project/strands-harness-optimizer/), 2026-06-08, Apache-2.0. It improves prompts, tools and skills with scored runs, not memories [B: [repository](https://github.com/strands-labs/harness-optimizer)]. **Not suitable.**
- **AgentCore Memory:** cloud only. The consolidation prompt is printed in the documentation: a "conservative memory manager" chooses `AddMemory`, `UpdateMemory` or `SkipMemory` for each new fact and keeps the language of the input [D: [system prompts](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory-system-prompt.html)]. No API to clean existing records was found; with a [self-managed strategy](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory-self-managed-strategies.html) the customer builds that step. **Take only the idea**; the license of the prompt text is unclear.

#### Databricks

- **MemCurrent** (2026-10-20): scheduled offline "dreaming" extracts lessons, writes them into files, splits oversized files, merges duplicates, resolves conflicts and generates an index `memory.md`; part of a cloud product, no code and no prompts published [B: [article](https://www.databricks.com/blog/memcurrent-designing-persistent-memory-production-agents)]. **Take only the idea**; its measurement is the most useful one from a vendor (section 3).
- **MLflow MemAlign:** Apache-2.0, [mlflow 3.19.0](https://pypi.org/project/mlflow/), 2026-12-21. It derives new guidelines for an AI judge from human feedback and adds them to the existing ones; no merging or cleaning [S: [optimizer.py](https://github.com/mlflow/mlflow/blob/master/mlflow/genai/judges/optimizers/memalign/optimizer.py)]. Needs DSPy and embeddings; MLflow has a long list of [known vulnerabilities](https://osv.dev/list?ecosystem=PyPI&q=mlflow), mostly in its server. **Not suitable.**

#### Redis, Neo4j, NVIDIA, Oracle, MongoDB

- **Redis agent-memory-server:** the README says it "is deprecated and is not the supported production path"; the successor is a managed or Kubernetes product [R: [README](https://github.com/redis/agent-memory-server)]. The old code has one good idea: a group of similar memories is merged only if **all** members are similar to each other, so that a "bridge" memory cannot join two different topics [S]. **Not suitable.**
- **neo4j-agent-memory:** Apache-2.0, [0.9.0](https://pypi.org/project/neo4j-agent-memory/), 2026-12-16, 685 KB. Four clean-up functions without a model (merge equal entities, mark long traces, mark replaced preferences, archive old conversations). All run as a dry run by default and return a report [S: [repository](https://github.com/neo4j-labs/agent-memory)]. Needs a Neo4j server. **Take only the idea** (dry run first, report, audit entry).
- **NVIDIA NeMo Agent Toolkit:** Apache-2.0, [1.10.0](https://pypi.org/project/nvidia-nat/), 2026-12-08. It connects to Mem0, Zep, MemMachine and Redis and only stores and retrieves [D: [memory docs](https://docs.nvidia.com/nemo/agent-toolkit/1.9/build-workflows/memory.html)]. **NeMo Curator** ([1.4.0](https://pypi.org/project/nemo-curator/), 2026-10-09) removes near-duplicate training data and needs PyTorch and Ray [S]. **Not suitable.**
- **oracleagentmemory:** [26.11.0](https://pypi.org/project/oracleagentmemory/), 2026-12-09, Apache-2.0 or UPL-1.0. The package contains only compiled `.pyc` files, so it can be neither checked nor copied, and it needs an Oracle Database [S]. **Not suitable.**
- **MongoDB:** the LangGraph and Strands connectors only store and retrieve [S/B: [langgraph-store-mongodb](https://pypi.org/project/langgraph-store-mongodb/), [Strands article](https://www.mongodb.com/company/blog/product-release-announcements/persistent-sessions-memory-for-strands)]; the [Atlas Agent Engine](https://mongodb.com/company/newsroom/press-releases/mongodb-launches-atlas-agent-engine-to-put-ai-agents-in-production-without-a-new-stack) is a cloud preview [B]. **Not suitable.**

#### Meta, Snowflake, Salesforce, Cloudflare, other Huawei projects

- **Meta FAIR, Self-Improving Memory:** optimizes the instructions that tell an agent how to load and save memory, not the notes. No code, weights or prompts are linked [B: [project page](https://facebookresearch.github.io/RAM/blogs/self_improving_memory/)]. **Announced only; take only the idea.**
- **Snowflake ArcticMem** (2026-07-29): a second model call decides add, update, delete or nothing; no open source found [Z: summary of the [article](https://www.snowflake.com/en/blog/engineering/arcticmem-persistent-memory-ai-agents/), the site refuses automated reading]. **Not suitable.**
- **Salesforce Agentforce Memory:** cloud, no code [B: [article](https://www.salesforce.com/blog/agentforce-memory-update)]. **Not suitable.**
- **Cloudflare Agent Memory:** managed beta; newer facts replace older ones with the same topic key [D: [concept page](https://developers.cloudflare.com/agent-memory/concepts/how-agent-memory-works/)]. **Not suitable.**
- **jiuwenswarm** (Huawei, Apache-2.0, [0.2.3](https://pypi.org/project/jiuwenswarm/), 2026-07-14): a "dreaming" sweep, off by default, extracts facts from sessions into `DREAMING.md` and removes the oldest above 50 entries; it does not improve existing notes [S: [repository](https://github.com/openJiuwen-ai/jiuwenswarm)]. **Not suitable.**

### Inferences

- The market splits into two groups. "New against old" (Memory Bank, AgentCore, TencentDB, ArcticMem) only decides what happens to a new fact. "Clean what is there" (Qwen Code, Anthropic's organizer, JiuwenMemory, altk-evolve, openJiuwen, DeerFlow, OpenViking, MemCurrent) is what our case needs.
- Two of the most useful sources belong to coding agents (Qwen Code, MiMo Code). They may overlap with the research on built-in memories, but they were not on the list of excluded products.
- The four phases "orient, gather, consolidate, prune" appear almost word for word in agent-memory-daemon and in similar form in MiMo Code. This suggests a common origin, possibly Claude Code's own prompt. This is a guess; it was not checked. Own wording is safer than copying these two prompts.

### Gaps

- A search for LinkedIn, Uber, Netflix, Adobe, SAP, ServiceNow, Samsung, Baidu, JD, Meituan and OPPO found no official optimizer; this is a weak "no", because only one search round was made.
- Not read, only seen in searches: MemEvolve from OPPO ([arXiv 2512.18746](https://arxiv.org/abs/2512.18746)), Auto-Dreamer ([arXiv 2605.20616](https://arxiv.org/abs/2605.20616)) and MemDream ([arXiv 2609.34545](https://arxiv.org/abs/2609.34545); trained repair policy, no code linked).
- The Google Memory Bank and Snowflake statements rest on search summaries.

## 2. For the best candidates: how does the optimization work step by step, how is the model called, what is needed, and how healthy is the project?

### Takeaway

The best parts complement each other: Qwen Code shows how to **apply** changes to Markdown notes safely, Anthropic's organizer prompt shows **what** to change in exactly our note format, JiuwenMemory and openJiuwen show **conflict and merge decisions as pure text calls**, IBM shows how to **prove that no note was forgotten**, and DeerFlow shows a cautious **review of old facts**. All six are MIT or Apache-2.0 and need changes before use.

### Cited Findings

#### 2.1 Qwen Code "dream" (Alibaba) — copy a part: manifest check, snapshot and restore, size plan

- **Record:** Apache-2.0 [S: [LICENSE](https://github.com/QwenLM/qwen-code/blob/main/LICENSE)]; TypeScript; [npm 0.34.0](https://www.npmjs.com/package/@qwen-code/qwen-code), 2026-12-29, 176 MB unpacked, 791 versions, so very active; the separate core package on npm is old (0.0.14, 2025-09-29), therefore the code can only be copied, not imported [S]. The dream files have about 2,200 lines: [dream.ts](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/dream.ts) (762), [dreamAgentPlanner.ts](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/dreamAgentPlanner.ts) (508), [dream-operations.ts](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/dream-operations.ts) (387), [dream-compaction.ts](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/dream-compaction.ts) (358), [dream-baseline.ts](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/dream-baseline.ts) (141).
- **Storage:** the same format as Claude Code: one Markdown file per memory with `name`, `description`, `type` (user, feedback, project, reference) and an index `MEMORY.md` that the program writes itself [S: [dream.ts](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/dream.ts), [design note](https://github.com/QwenLM/qwen-code/blob/main/docs/design/2026-11-04-auto-memory-reference.md)].
- **Steps** [S: files above]:
  1. Start only after 24 hours and 5 sessions, with a lock file.
  2. Take a snapshot of all note files.
  3. Choose the work: notes that changed since the last run, or a size plan (text above 1,200 characters is a soft limit, above 2,400 a hard limit; notes missing from the index come first; 12 notes per batch).
  4. An agent (at most 8 turns, 5 minutes) merges duplicates, shortens, splits, corrects facts only with clear evidence, turns relative dates into absolute dates and completes the frontmatter. It must not touch `MEMORY.md`.
  5. The agent does not delete anything itself. It writes `.dream-operations.json`, for example `{"version":1,"delete":["project/old.md"],"operations":[{"type":"dedupe","sources":["project/old.md"],"target":"project/canonical.md"},{"type":"split","source":"feedback/long.md","targets":["feedback/rule-a.md","feedback/rule-b.md"]}]}`.
  6. The program checks this list: only files from the snapshot that have not changed since; no symlinks and no path outside the folder; the target must be a valid note; no source in two operations; every source also in `delete`; the folders `pinned/` and `archive/` are protected.
  7. Invalid or forbidden changes are restored from the snapshot (function `restoreFailedDreamChanges` in `dream.ts`, line 305); allowed deletes are carried out.
  8. The index is rebuilt, and figures before and after are reported (number of notes, characters, notes missing from the index, oversized notes).
- **Rules in the prompt:** "Age or length alone never justifies discarding a fact"; "Leave already-concise, unchanged files untouched to avoid needless rewrites" [S: [dreamAgentPlanner.ts](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/dreamAgentPlanner.ts)]. For user-wide notes: "Never delete a stale file without a replacement"; archive only notes that were not used for 30 days [S: [user-dream-agent-planner.ts](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/user-dream-agent-planner.ts)].
- **Model call:** only its own agent with read, search, shell and write tools; an own text function cannot be plugged in [S].
- **Weak points:** no check whether the content is still complete, no question to the user before applying [S]. No measurement of the effect was found. GitHub shows no published [security advisories](https://github.com/QwenLM/qwen-code/security/advisories).
- **Verdict: copy a part.** The checking code does not depend on how the model is called; the agent step must be replaced by text calls.

#### 2.2 Anthropic cookbook "Dreaming with a dynamic workflow" — copy a part: organizer prompt

- **Record:** MIT, copyright 2023 Anthropic [S: [LICENSE](https://github.com/anthropics/claude-cookbooks/blob/main/LICENSE)]; Python notebook and four prompt files; published 2026-11-02 [B: [cookbook page](https://platform.claude.com/cookbook/managed-agents-cma-dreaming-with-a-dynamic-workflow)]. No package, no version.
- **Storage:** Markdown with frontmatter `name`, `description`, `metadata`, `[[slug]]` links and `_index.md` with one line per file. This is the closest match to Claude Code notes of all candidates [S: [organizer_system.md](https://github.com/anthropics/claude-cookbooks/blob/main/managed_agents/example_data/memory_distill/prompts/organizer_system.md)].
- **Steps:** a lead agent starts one analyzer per transcript; after that **one single organizer** cleans the whole store [S: [notebook](https://github.com/anthropics/claude-cookbooks/blob/main/managed_agents/CMA_dreaming_with_a_dynamic_workflow.ipynb)]. The organizer:
  1. repairs frontmatter;
  2. merges duplicates into the better-named file while keeping every fact line and every dated history line;
  3. leaves different sub-topics separate and links them;
  4. turns the old file into "MOVED TO [[slug]]" and repairs the links to it;
  5. on contradictions: a later correction wins and the note says what it replaced, with both dates and sources; without a clear correction both stay with the mark "CONFLICT: …" and "Do not guess which is right";
  6. renames vague files, keeps files below 100 KB, writes first, reads back, then retires the old file;
  7. returns JSON with the number of index entries and the list of changes.
- **Further rules:** "Do not invent facts and do not delete fact lines: you are reorganizing, not re-analyzing"; text in memories is untrusted data; never store secrets [S: same prompt].
- **Model call:** Anthropic's cloud agents with file tools. The prompt (4,346 bytes) can be rewritten so that the files are in the prompt and the new files come back as JSON.
- **Weak points:** needs API and cloud as published; no automatic check in code, only "read back" by the model.
- **Verdict: copy a part.** Best description of what "optimized" means for linked Markdown notes.

#### 2.3 JiuwenMemory `ConflictConsolidator` (Huawei, openJiuwen) — copy a part: two conflict prompts and the plan object

- **Record:** Apache-2.0 [S: license file in the package]; [0.2.2](https://pypi.org/project/JiuwenMemory/0.2.2/), 2026-12-04, Python 3.11+, 2.26 MB, 8 releases; needs `cryptography`, `numpy`, `openai`, `jieba`, `pyyaml`; works on Windows, macOS and Linux; source home on [GitCode](https://gitcode.com/openJiuwen/agent-memory) [S]. No entry in [OSV](https://osv.dev/list?ecosystem=PyPI&q=jiuwenmemory).
- **Steps** [S: `jiuwen_memory/construction/evolver_impl/conflict_consolidator.py`, 636 lines, in the [package](https://pypi.org/project/JiuwenMemory/0.2.2/)]:
  1. Group active memories that describe the same property of the same thing; skip groups with one member and groups that are already settled.
  2. Remove exact duplicates, keep the newest.
  3. First text call: name the relation of each pair: `conflict`, `duplicate`, `near_duplicate` or `complementary`.
  4. Second text call: plan the actions `create`, `merge`, `update` or `archive`.
  5. The result is a `ConsolidatePlan` without side effects (`additions`, `replacements`, `retire`, `processed_unit_ids`, `run_id`). Unknown ids are dropped; if a call fails, the group stays for a later try.
  6. A separate step applies the plan. Replaced entries are only marked `SUPERSEDED`, later `FORGOTTEN`, and stay available for checking.
- **Rules in the prompts** [S: `jiuwen_memory/construction/schema_prompts.py`, from lines 421 and 469]: "Currentness is decided by time, NOT by plausibility"; if the time is equal or unknown, do not archive; "False archival is worse than leaving both"; "Prefer the least destructive action. Never drop a unique name, date, place, or detail." Another merge prompt in `orchestrating_evolver.py` asks to write in the language of the input, which matters for Vietnamese notes.
- **Model call:** text only, and an own class can be registered [S]:

```python
class LLM(Plugin):
    @abstractmethod
    def chat(self, messages: list[ChatMessage], **options: object) -> str: ...
    def generate(self, prompt: str, **options: object) -> str: ...
# registered with @LlmProducer.register("<name>")
```

- **Weak points:** the truth lies in SQLite; Markdown is only a view. The grouping needs structured memories (thing + property), which free notes do not have.
- **Verdict: copy a part.** The only checked package that already has the call shape we need and separates planning from applying.

#### 2.4 IBM altk-evolve — copy a part: merge prompt with full accounting, retention rules

- **Record:** Apache-2.0 [S: [LICENSE](https://github.com/AgentToolkit/altk-evolve/blob/main/LICENSE)]; [altk-evolve-core 1.10.0](https://pypi.org/project/altk-evolve-core/), 2026-11-20, Python 3.12+, 514 KB plus LiteLLM, NumPy, Pydantic, Jinja2 [S]. No entry in [OSV](https://osv.dev/list?ecosystem=PyPI&q=altk-evolve). The README warns that the local web interface has no login: any local process can read and change memories [R: [README](https://github.com/AgentToolkit/altk-evolve)].
- **Steps** [S: [clustering.py](https://github.com/AgentToolkit/altk-evolve/blob/main/altk_evolve/llm/guidelines/clustering.py), [combine_guidelines.jinja2](https://github.com/AgentToolkit/altk-evolve/blob/main/altk_evolve/llm/guidelines/prompts/combine_guidelines.jinja2), [evolve_client.py](https://github.com/AgentToolkit/altk-evolve/blob/main/altk_evolve/frontend/client/evolve_client.py)]:
  1. Find candidates with embeddings (similarity 0.80 and higher), build groups, split groups that are too large.
  2. One text call per group; the input guidelines are numbered. "Merge two guidelines ONLY when following one is equivalent to following the other"; "when in doubt, do not merge"; "Do NOT invent advice"; "Every input guideline index must appear in exactly one consolidated guideline's `source_indices`."
  3. The code function `_attribute_support()` gives every input to exactly one output and **carries inputs that the model forgot through unchanged**; each result stores where it came from (`merged_from` with SHA-256).
  4. New entries are written first, then the old ones are deleted; a failed group is skipped; rounds repeat until nothing shrinks. The command `evolve entities consolidate` only shows the groups by default.
- **Retention without a model:** a file of 582 lines that needs only the Python standard library marks or deletes notes by age or by last use, runs dry by default and keeps notes if no usage data exists [S: `plugin-source/lib/retention.py` in the [repository](https://github.com/AgentToolkit/altk-evolve)]. The skill says about deleting: "there is no undo" [S].
- **Model call:** LiteLLM with keys or a proxy; the prompt itself is text in, JSON out. Grouping needs an embedding model, so this step must be replaced.
- **Weak points:** the originals are deleted and there is no undo in the main program.
- **Verdict: copy a part.** Best protection against silently lost notes.

#### 2.5 openJiuwen agent-core "auto-dream" (Huawei) — copy a part: grouping and merging with text calls only

- **Record:** Apache-2.0 [S: [LICENSE](https://github.com/openJiuwen-ai/agent-core/blob/develop/LICENSE)]; [openjiuwen 0.1.23.post1](https://pypi.org/project/openjiuwen/), 2026-12-22, 9.4 MB with very many dependencies [S]. No entry in [OSV](https://osv.dev/list?ecosystem=PyPI&q=openjiuwen).
- **Steps** [S: [dream.py](https://github.com/openJiuwen-ai/agent-core/blob/develop/openjiuwen/agent_evolving/ttse/dream.py), 2,035 lines, [prompts.py](https://github.com/openJiuwen-ai/agent-core/blob/develop/openjiuwen/agent_evolving/ttse/prompts.py), lines 251–560]:
  1. Start after 24 hours or every 50 tasks; skip if there are fewer than 8 rules.
  2. Remove rules that were not used for 90 days.
  3. **Without embeddings:** the first text call sorts up to 80 rules into groups or attaches them to known groups (`DREAM_CLUSTER_SYSTEM`, `dream_cluster_prompt`).
  4. The second text call decides per group: `MERGE`, `KEEP_DISTINCT` or `REWRITE`, with the numbers of merged and kept rules (`DREAM_CATEGORY_MERGE_SYSTEM`, `dream_category_merge_prompt`).
  5. Safe defaults in code: rules the model does not mention stay; a missing decision means `KEEP_DISTINCT`.
  6. Groups are cached and only changed groups are checked again.
- **Model call:** one helper `invoke_text_with_retry(llm, model, prompt, …)`, so text in, text out [S].
- **Related:** the folder [`core/memory/lite`](https://github.com/openJiuwen-ai/agent-core/tree/develop/openjiuwen/core/memory/lite) uses the Claude Code note format but only checks a new note against old ones (redundant, conflicting, none) [S].
- **Weak points:** works on a JSON list of short rules, not on notes; removing by "not used for 90 days" needs usage data. No measurement of the clean-up was found.
- **Verdict: copy a part.** Solves our "no embeddings" problem.

#### 2.6 DeerFlow memory (ByteDance) — copy a part: review of old facts and careful merging

- **Record:** MIT, copyright 2025 Bytedance [S: [LICENSE](https://github.com/bytedance/deer-flow/blob/main/LICENSE)]; Python; releases 2.0.0 (2026-06-15), 2.1.0 (2026-09-24), 2.2.0 (2026-10-29) [S: [releases](https://github.com/bytedance/deer-flow/releases)]; not on PyPI on 2026-12-29 [S: [404](https://pypi.org/pypi/deer-flow/json)], so only copying is possible.
- **Known vulnerabilities, none in the memory part:** [CVE-2026-34430](https://nvd.nist.gov/vuln/detail/CVE-2026-34430) (sandbox escape), [CVE-2026-40518](https://nvd.nist.gov/vuln/detail/CVE-2026-40518) (path traversal), [CVE-2026-32859](https://api.osv.dev/v1/vulns/CVE-2026-32859) (stored script injection) [Z].
- **Steps** [S: [updater.py](https://github.com/bytedance/deer-flow/blob/main/backend/packages/harness/deerflow/agents/memory/backends/deermem/deermem/core/updater.py), [staleness_review.yaml](https://github.com/bytedance/deer-flow/blob/main/backend/packages/harness/deerflow/agents/memory/backends/deermem/deermem/core/prompts/staleness_review.yaml), [consolidation.yaml](https://github.com/bytedance/deer-flow/blob/main/backend/packages/harness/deerflow/agents/memory/backends/deermem/deermem/core/prompts/consolidation.yaml)]:
  1. **Review of old facts (on by default):** every fact has an expected number of valid days. Facts past this date (or 90 days) are shown to the model, which answers `KEEP`, `REMOVE` with a reason, or `EXTEND` with new days. At most 10 removals per run; user corrections are protected. "Be conservative - when in doubt, KEEP. Removing a valid fact is worse than keeping a slightly stale one".
  2. **Merging (off by default):** only categories with at least 8 facts, at most 3 groups and 8 sources per run; "must preserve ALL key details from source facts".
  3. Checks in code: ids must exist and may be used only once; the certainty of the result is not higher than that of its sources; if a replacement fails, the old fact is not deleted.
- **Honest warning in the settings:** merging is off "because consolidation is lossy (source content is not preserved, only consolidatedFrom IDs)" until a backup and audit solution exists [S: [config.py](https://github.com/bytedance/deer-flow/blob/main/backend/packages/harness/deerflow/agents/memory/backends/deermem/deermem/config.py)].
- **Model call:** both prompts are short text blocks inside the normal memory update; the model comes from LangChain or is handed in by the host program [S].
- **Weak points:** the store is `memory.json`; no measurement of the clean-up was found.
- **Verdict: copy a part** (two prompts of 1.3 and 1.9 KB and the guard rules).

### Inferences

- A pipeline for our case can be built from text calls only: snapshot; checks without a model (exact duplicates, broken links, missing frontmatter, index out of date, size); one call that sorts names and descriptions into groups (2.5); one call per group with the full, numbered notes that returns a plan (2.3, 2.4); check of the plan by code (2.1, 2.4); a separate check of the content; diff with reason for the user; apply, rebuild the index, keep the backup.
- The numbers of Qwen Code (12 notes per batch) and openJiuwen (80 short rules per grouping call) are good starting values. With 300 notes of 1–10 KB, sending everything in one prompt is not realistic, but names and descriptions of 300 notes fit into one grouping call.
- For contradictions, two rules exist: "newest wins" (OpenAI cookbook, JiuwenMemory) and "keep both and mark, unless a later correction is explicit" (Anthropic, JiuwenMemory when the time is unknown). For notes a user relies on, the second one is safer, because the change date of a file is not the date of the fact.
- Passing a long prompt as a command-line argument, as agent-memory-daemon does for its client, can fail on Windows because of the length limit of command lines. Standard input or a file is safer. (Known platform limit, not checked again here.)

### Gaps

- None of the code was run, so quality with a real model, on Windows and with Vietnamese notes is unknown.
- "No entry in OSV" and "no published advisory" do not mean that a project was audited.
- JiuwenMemory's source was read from the PyPI package, not from GitCode; activity there was not checked.

## 3. What evidence exists that optimizing makes memories better?

### Takeaway

Direct evidence is thin. The best vendor measurement (Databricks) says offline consolidation helps; the best independent study (University of Illinois and Tsinghua) says that repeated rewriting by models makes memories **worse**, while deleting without rewriting helps. No product found measures its own result before and after.

### Cited Findings

| Source | Who measured | Compared with | Result | What it proves for us |
|---|---|---|---|---|
| [Databricks MemCurrent](https://www.databricks.com/blog/memcurrent-designing-persistent-memory-production-agents) [B] | Vendor, internal test, 114 cases | No memory; online notes only | No memory 22.3%, online tools alone 53.9%, offline dreaming alone 63.5%, both 66.1% | Offline extraction **plus** clean-up helps; the clean-up alone was not measured |
| [Useful Memories Become Faulty When Continuously Updated by LLMs](https://arxiv.org/abs/2605.12978) [P] | University of Illinois, Tsinghua | Raw records; no memory | Table 5: rewriting in place 43.2; add only 50.0; add + delete without rewriting 64.0; raw records 76.6. Many small updates lose 17–38 points against one pass over everything (Figure 3) | Repeated rewriting is the most damaging step; removing helps; one rare pass over the whole set is much safer than many small ones |
| [Anthropic, components of agent memory](https://www.anthropic.com/engineering/components-of-agent-memory) [B] | Vendor, 25 questions | Fewer dreaming sessions | Wiki alone 13% to 48% of the criteria from 2 to 128 sessions | Repeated work helps when sources stay available and claims are checked against them |
| [IBM agent-wiki experiments](https://github.com/AgentToolkit/altk-evolve/blob/main/explorations/agent-wiki/experiments/RESULTS-SUMMARY.md) [S] | IBM team, 16 tasks, 3 runs each | Empty memory | Cost −20%, time −38%, accuracy equal (96%) | Good memory saves cost; not a test of cleaning |
| [IBM pruned-index test](https://github.com/AgentToolkit/altk-evolve/blob/main/explorations/agent-wiki/experiments/pruned-index-hypothesis.md) [S] | IBM team, same small set | Same notes with an outdated index | Rebuilding the index cut the median cost from $0.2323 to $0.1934 (−17%) and output tokens by 38% | After cleaning, the index must be rebuilt, or the result is worse than before |

- **The independent warning in detail:** seven published memory systems (LangMem, Mem0, ProPlay, ACE, AWM, Letta, Dynamic Cheatsheet) were tested with two models; each falls below its own best value in at least one setting. "Consolidating the same trajectories in one pass also beats streaming them, so the damage comes from repeated rewriting rather than from the evidence": with one pass over everything the model stayed at its best value even after 50 refresh rounds, with an update after each problem it fell to 52.6% by round 10. The authors advise to keep the raw records as "first-class evidence" and to start consolidation deliberately instead of after every interaction [P: [arXiv 2605.12978](https://arxiv.org/html/2605.12978v2)]. The paper contradicts itself in one number: the abstract says GPT-5.4 "fails on 54%" of problems it had solved without memory, the main text says it fails on 46% and falls to 54% accuracy; so read it as "about half". The test tasks are puzzles and simulated environments, not notes about a software project.
- **Anthropic's own failure example:** several agents wrote into one shared table; only 41 of 57 facts survived. With one agent per file that copied the terms word for word, 57 of 57 survived [B: [article](https://www.anthropic.com/engineering/components-of-agent-memory)].
- **Anthropic's cookbook** measures cost, not quality before and after: 11 transcripts for $0.36, about 50 for about $8; two cost settings kept "about the same share of a fixed list of facts" [B: [cookbook](https://platform.claude.com/cookbook/managed-agents-cma-dreaming-with-a-dynamic-workflow)].
- **IBM, memory against no memory:** AppWorld 50.0% to 64.3% with GPT-4.1 [R: [README](https://github.com/AgentToolkit/altk-evolve)]; papers [2603.10600](https://arxiv.org/abs/2603.10600), [2609.32091](https://arxiv.org/abs/2609.32091) and [2611.26361](https://arxiv.org/abs/2611.26361). This does not isolate the merging step.
- **Alibaba ReMe:** LongMemEval 88.8% to 91.6% on 250 held-out questions, but by tuning the program around the memory, not by cleaning notes [P/R: [arXiv 2611.34624](https://arxiv.org/abs/2611.34624)]; an earlier ReMe paper is in [ACL 2026 Findings](https://aclanthology.org/2026.findings-acl.829/).
- **Meta FAIR:** automatically improved memory instructions reach 56.0 against 44.6 for the best human version. The best version was chosen on the same tasks that are reported, and 37 of 44 attempts were no improvement [B: [project page](https://facebookresearch.github.io/RAM/blogs/self_improving_memory/)].
- **Huawei:** claims such as "15% better than OpenClaw's memory" and "tokens −50%" were found only in news articles [B: [TechTimes](https://www.techtimes.com/articles/319523/20260702/ai-agent-memory-learns-across-sessions-huawei-framework-ships-china-data-risk.htm)].
- **Snowflake:** pass rate 47% to 73% over seven internal tasks, two of them equal or slightly worse [Z: summary of the [article](https://www.snowflake.com/en/blog/engineering/arcticmem-persistent-memory-ai-agents/)].
- **Google ReasoningBank:** +8.3% on WebArena and +4.6% on SWE-Bench-Verified against no memory; authors' numbers; no consolidation involved [P: [arXiv 2509.25140](https://arxiv.org/abs/2509.25140)].
- **Qwen Code, JiuwenMemory, openJiuwen auto-dream, DeerFlow, OpenAI's memory prompts:** no published measurement of the clean-up step was found.

### Inferences

- The findings of Anthropic and of the independent study do not contradict each other: notes improved where the original sources stayed available and were checked; they got worse where a model rewrote its own summaries again and again.
- Consequences for our case: (1) keep the original text as backup; (2) prefer deleting exact repeats, merging with the original sentences, and links over free rewriting; (3) do not touch notes that were already optimized and have not changed; (4) run rarely and look at a whole group of notes at once, instead of rewriting a little after every session; (5) if a note is optimized again, start from the kept original text, not from the last optimized version; (6) always rebuild and check the index.
- "Not worse than before" must be built by ourselves. A practical check with text calls only: list all facts of the old notes as numbered lines; ask a second, separate call whether each fact is still in the new notes and whether the new notes contain facts without a source; accept the change only if nothing is missing and nothing is new. The three checks from OpenAI's older cookbook (duplicates, conflicts, non-invention) and Anthropic's 100-point rubric can give the score.

### Gaps

- No measurement was found for small sets of Markdown notes of a coding agent (5–300 notes) before and after cleaning.
- The vendor numbers were not repeated by anyone else, as far as was found.
- The license of the evaluation code of the independent study ([Memory-Collapse-Eval](https://github.com/DylanZSZ/Memory-Collapse-Eval)) was not checked.

## 4. Which single modules or prompts could be copied (vendored) on their own under their license?

### Takeaway

Nine parts can be copied on their own: five prompt sets (Anthropic organizer, JiuwenMemory conflict, openJiuwen grouping and merging, IBM merging, DeerFlow review), one checking module (Qwen Code), one retention module (IBM), one rule text (ReMe) and one rubric (Anthropic). All are MIT or Apache-2.0.

### Cited Findings

| Order | Part | File | License | What must be changed |
|---|---|---|---|---|
| 1 | Check and apply a change list; snapshot and restore; size plan | Qwen Code [dream-operations.ts](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/dream-operations.ts), `restoreFailedDreamChanges` in [dream.ts](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/dream.ts), [dream-baseline.ts](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/dream-baseline.ts), [dream-compaction.ts](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/memory/dream-compaction.ts) | Apache-2.0 | Remove the links to Qwen's own path and note types; add a preview for the user; the change list comes from text calls |
| 2 | Rules for merging, linking, conflicts and moved notes | Anthropic [organizer_system.md](https://github.com/anthropics/claude-cookbooks/blob/main/managed_agents/example_data/memory_distill/prompts/organizer_system.md) (4.3 KB) | MIT | `_index.md` becomes `MEMORY.md`; no file tools: notes go into the prompt, new files come back as JSON |
| 3 | Merge prompt with numbered sources, and the code that accounts for every input | IBM [combine_guidelines.jinja2](https://github.com/AgentToolkit/altk-evolve/blob/main/altk_evolve/llm/guidelines/prompts/combine_guidelines.jinja2) (54 lines), `_attribute_support()` in [clustering.py](https://github.com/AgentToolkit/altk-evolve/blob/main/altk_evolve/llm/guidelines/clustering.py) | Apache-2.0 | "Guideline" becomes "note"; keep the originals instead of deleting them |
| 4 | Relation prompt, action prompt and plan object | JiuwenMemory `schema_prompts.py` (from lines 421 and 469), `ConsolidatePlan` in `conflict_consolidator.py` ([package](https://pypi.org/project/JiuwenMemory/0.2.2/)) | Apache-2.0 | Replace "thing + property" groups by groups of notes; comments are Chinese |
| 5 | Grouping and merge decision without embeddings | openJiuwen [prompts.py](https://github.com/openJiuwen-ai/agent-core/blob/develop/openjiuwen/agent_evolving/ttse/prompts.py) (`dream_cluster_prompt`, `dream_category_merge_prompt`) | Apache-2.0 | Written for short rules; use name and description of the notes for grouping |
| 6 | Review of old facts; careful merging | DeerFlow [staleness_review.yaml](https://github.com/bytedance/deer-flow/blob/main/backend/packages/harness/deerflow/agents/memory/backends/deermem/deermem/core/prompts/staleness_review.yaml), [consolidation.yaml](https://github.com/bytedance/deer-flow/blob/main/backend/packages/harness/deerflow/agents/memory/backends/deermem/deermem/core/prompts/consolidation.yaml) | MIT | Notes have no expected valid days; derive them from type and date |
| 7 | Rule text "Merge without losing evidence" | ReMe [reme-record/SKILL.md](https://github.com/agentscope-ai/ReMe/blob/main/reme/builtin/skills/reme-record/SKILL.md) (60 lines) | Apache-2.0 | Remove ReMe's commands |
| 8 | Quality rubric with 100 points, "diff + why" | Anthropic [quality-criteria.md](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/claude-md-management/skills/claude-md-improver/references/quality-criteria.md) (2.6 KB) | Apache-2.0 | Made for `CLAUDE.md`; weights for notes must be set again |
| 9 | Mark or remove notes by age and use, without a model | IBM `plugin-source/lib/retention.py` (582 lines, standard library only) in the [repository](https://github.com/AgentToolkit/altk-evolve) | Apache-2.0 | Use only "mark", never "delete"; needs usage data for the second rule |

- **Also usable as text:** OpenAI's older cookbook prompt (MIT, one cell) [S: [notebook](https://github.com/openai/openai-cookbook/blob/01c41eeb5a83c87ec4202f9373a31902069c3e23/examples/agents_sdk/context_personalization.ipynb)] and rules from the Agents SDK prompt (MIT) [S: [prompt](https://github.com/openai/openai-agents-python/blob/main/src/agents/sandbox/memory/prompts/memory_consolidation_prompt.md)].
- **Do not copy:** OpenViking core (AGPL-3.0) [S: [LICENSING.md](https://github.com/volcengine/OpenViking/blob/main/LICENSING.md)], MiMo Code (MIT with extra use restrictions) [S: [USE_RESTRICTIONS.md](https://github.com/XiaomiMiMo/MiMo-Code/blob/main/USE_RESTRICTIONS.md)], the prompts in the AWS documentation (license unclear), Oracle's package (compiled only).
- **Duties:** MIT asks to keep the copyright and permission text [S: [example](https://github.com/bytedance/deer-flow/blob/main/LICENSE)]; Apache-2.0 asks to include the license, keep notices and mark changed files [S: [section 4](https://www.apache.org/licenses/LICENSE-2.0)]. No NOTICE file was found at the top level of Qwen Code, altk-evolve, agent-core, ReMe and claude-plugins-official, nor in the JiuwenMemory package, so only the license text and a note about changes are needed there [S].

### Inferences

- Smallest useful set: 1 + 2 + 3 (safe apply, right rules for our format, proof that nothing was forgotten). Parts 4 and 5 are the next step for contradictions and for grouping without embeddings; part 6 for old facts.
- Part 1 is TypeScript, so it fits an app with TypeScript or Rust; parts 2–8 are mostly text and fit any language.

### Gaps

- The copied parts were not tested outside their projects; the size of the changes is an estimate from reading.
- This is not legal advice; for the two Huawei projects and Qwen Code no check was made whether parts of the prompts come from other products.
