# Optimizer packages with a before/after check, and the evidence on automatic memory optimization

As of 2026-12-29. Tags show how each claim was checked: **[source]** = I read the code or the LICENSE file; **[paper]** = I read the relevant parts of the full text; **[abstract]** = only the abstract; **[registry]** = PyPI or npm metadata; **[README]**, **[docs]**, **[blog]** = only that page. Results are marked as **independent**, **authors' own**, **vendor claim** or **preprint**. No third-party code was installed or run. All call counts marked "my calculation" come from the defaults in the source code.

## Which optimizer packages can improve memory notes with a measured before/after check?

### Takeaway

Two ready packages meet the hard requirements: `gepa` for Python (first choice: MIT, no dependencies, takes our own text-in/text-out function) and `@ax-llm/ax` for TypeScript (second choice). Both rewrite a whole text by default, the most harmful kind of edit in the best available study, so they need our own add/delete proposer and a fixed call budget. For routine clean-up of 5–300 notes, a small own gate is the better first step: bounded edits with a held-out check as in CodexOpt, and three loss checks before every merge as in MEMOIR.

### Cited Findings

#### Overview

| Package | Latest version, date | License | Own model function? | Main point | Verdict |
|---|---|---|---|---|---|
| [GEPA](https://github.com/gepa-ai/gepa) | 0.1.4, 2026-07-15 | MIT (file read) | Yes, any callable | No dependencies | **Use as it is**, as an optional second stage |
| [Ax](https://github.com/ax-llm/ax) (npm) | 25.6.16, 2026-12-26 | Apache-2.0 (file read) | Yes, own service object | TypeScript; prefers the new text on a tie | **Second choice**, if the optimizer must run in TypeScript |
| [CodexOpt](https://github.com/SuperagenticAI/CodexOpt) | 0.2.0, 2026-05-26 | MIT (file read) | Yes, small protocol | One author, one dependency | **Copy a part** (gate, patch operations) |
| [MEMOIR](https://github.com/AnandMayank/MEMOIR) | 0.1.0-alpha, paper 2026-11-05 | MIT file, but the README limits sharing | Yes, a callable | Research code | **Take the idea**, write it again from the paper |
| [MemOp](https://github.com/xhguo7/MemOp) | Repository, 2026 | MIT (file read) | No, trains a model | GPU training | Idea only |
| [Regimes](https://github.com/yoheinakajima/regimes) | 0.1.0, paper 2026-06-08 | Apache-2.0 (file read) | Keys for live runs | Python 3.11 only | Idea only |
| [DSPy](https://github.com/stanfordnlp/dspy) | 3.5.1, 2026-12-18 | MIT (file read) | Yes, engine object | 13 dependencies, API changes | Not needed on top of GEPA |
| [ACE, official](https://github.com/ace-agent/ace) | 0.1.0, not on PyPI | Apache-2.0 (file read) | No | PyTorch, faiss | Idea only |
| [ace-framework (Kayba)](https://github.com/kayba-ai/agentic-context-engine) | 0.13.0, 2026-09-23 | Apache-2.0 (file read) | Only through own role classes | Python 3.12+, no gate seen | Idea only |
| [Dynamic Cheatsheet](https://github.com/suzgunmirac/dynamic-cheatsheet) | Not on PyPI | MIT (file read) | No | Rewrites everything, no test | Not suitable |
| [TextGrad](https://github.com/zou-group/textgrad) | 0.1.8, 2025-03-26 | MIT (file read) | Yes, by subclass | 21 months without a release | Not suitable |
| [MLflow with MemAlign](https://github.com/mlflow/mlflow) | 3.19.0, 2026-12-21 | Apache-2.0 (file read) | No, only a model address | Prompt registry, embeddings | Not suitable |
| [Opik optimizer](https://github.com/comet-ml/opik) | 3.2.0, 2026-08-11 | Apache-2.0 (file read) | No, only a model name | Needs an Opik server or cloud | Not suitable |
| [AdalFlow](https://github.com/SylphAI-Inc/AdalFlow) | Quarantined on PyPI | MIT (file read) | Not relevant now | Supply-chain attack, 2026-12-24 | Not suitable now |
| [ReasoningBank](https://github.com/google-research/reasoning-bank) | Repository only | Apache-2.0 (file read) | No | PyTorch, browser setup | Idea only |
| [MemEvolve](https://github.com/bingreeky/MemEvolve) | Repository only | Apache-2.0 (file read) | Not checked | Changes the memory system, not notes | Not suitable |
| [Arize prompt-learning](https://github.com/Arize-ai/prompt-learning) | Repository only | Elastic License 2.0 (file read) | No | License is not permissive | Not suitable |
| [StackMemory](https://www.npmjs.com/package/@stackmemoryai/stackmemory) | 1.14.0, 2026-07-14 | PolyForm Noncommercial (registry) | Not checked | License is not permissive | Not suitable |
| [dspy-rs](https://github.com/krypticmouse/DSRs) (Rust) | 0.7.3, 2025-11-14 | Apache-2.0 (file read) | Not seen, takes an address or provider name | 13 months without a release | Not suitable |
| [gepa crate](https://github.com/Epistates/gepars) (Rust) | 0.1.0, 2026-05-06 | MIT (file read) | Not in its main function | One release, 36 downloads | Not suitable yet |

#### GEPA (best fit)

- **Who, license, size:** Lakshya A. Agrawal (UC Berkeley) and others. MIT. Python 3.10 to 3.14, no core dependencies, wheel 283 KB, 36 releases since 2025-08-11. [source, registry] [PyPI](https://pypi.org/project/gepa/)
- **What it optimizes:** `optimize_anything(seed_candidate, evaluator, dataset, valset, objective, background, config)` takes one text or a dictionary of named texts, so each note can be one entry. The evaluator is our own Python function and returns a score, or a score plus feedback text. [source] [optimize_anything.py](https://github.com/gepa-ai/gepa/blob/main/src/gepa/optimize_anything.py)
- **Our own function plugs in:** the model interface is any callable that takes the prompt and returns a string, passed as `ReflectionConfig(reflection_lm=my_function)`. The default is the string `"openai/gpt-5.1"`, which goes through litellm, so it must be replaced. [source] [optimize_anything.py](https://github.com/gepa-ai/gepa/blob/main/src/gepa/optimize_anything.py)
- **Steps:** (1) score the start version on the whole validation set; (2) pick a parent from the best candidates; (3) score it on 3 training examples; (4) one model call reads scores and feedback and proposes a new text; (5) score the new text on the same 3 examples; (6) keep it only if the sum is strictly higher; (7) then score it on the whole validation set. The result is the candidate with the best validation mean, and the start version wins a tie. [source] [repository](https://github.com/gepa-ai/gepa)
- **Settings we must change:** `parallel` is on by default with one worker per CPU, too many for a command-line client; `cache_evaluation` is off; a stop such as `max_metric_calls` is required. `use_cloudpickle=True` falls back to normal pickle if that extra is missing. The saved run state is a pickle file, so only run folders we wrote ourselves may be loaded. [source] [repository](https://github.com/gepa-ai/gepa)
- **Main risk:** the built-in prompt asks for "a complete, drop-in replacement for the current component", which is in-place rewriting. I found no length limit in the code either, so our own evaluator or proposer must reject texts that grow too long. The way around the rewriting is in the API: `custom_candidate_proposer` takes our own function `(candidate, feedback, parts_to_change) -> new parts`, which can apply add and delete edits only. [source] [optimize_anything.py](https://github.com/gepa-ai/gepa/blob/main/src/gepa/optimize_anything.py)
- **Evidence, authors' own (ICLR 2026):** GEPA reaches the best validation score of reinforcement learning (GRPO) with 243–1,179 runs instead of 24,000. Total budgets in the paper were 1,839–7,051 runs, and most of them went into validation. [paper] [arXiv 2507.19457](https://arxiv.org/abs/2507.19457)
- **Evidence, authors' own (2026):** learned skill texts for one code repository raised Claude Code with Haiku 4.5 from 79.3% to 98.3% and with Sonnet 4.5 from 94.8% to 100%, for $50. Feedback text helps a lot: 0.80 after 100 runs against about 600 with the score alone. A weaker proposing model gave weaker results. [paper] [arXiv 2605.19633](https://arxiv.org/abs/2605.19633)
- **Evidence, independent:** a gain may hold only for the model it was tuned with. A simplified GEPA tuned prompts with DeepSeek-V3.2. On Claude Sonnet 4.6 a plain hand-written prompt was better in both tests, on GLM 5 in one of two. The final prompts were about twice as long as the first ones, which works against a folder with a size limit. The authors call the work preliminary: two benchmarks, four models (workshop paper). [paper] [arXiv 2603.28038](https://arxiv.org/abs/2603.28038)
- **Evidence, independent:** GEPA repaired a memory damaged by repeated rewriting only partly, from 47.9±5.0 to 66.3±4.4, and did so by telling the solver to distrust the memory. [paper] [arXiv 2605.12978](https://arxiv.org/abs/2605.12978)
- **Unreleased work:** the main branch has an engine that starts `claude --print` itself, with sandboxes for Linux and macOS only; no Windows sandbox was mentioned. [source] [repository](https://github.com/gepa-ai/gepa)
- **Verdict:** use as it is, but only for a deliberate deeper run with our own function, our own proposer and a fixed budget.

Usage sketch, checked against the signatures but not run ([source](https://github.com/gepa-ai/gepa/blob/main/src/gepa/optimize_anything.py)):

```python
from gepa.optimize_anything import optimize_anything, GEPAConfig, EngineConfig, ReflectionConfig

result = optimize_anything(
    seed_candidate={"note_a.md": "...", "note_b.md": "..."},
    evaluator=my_check,            # (candidate, example) -> (score, {"Feedback": "..."})
    dataset=train_questions, valset=held_out_questions,
    objective="...", background="...",
    config=GEPAConfig(
        engine=EngineConfig(max_metric_calls=150, parallel=False, cache_evaluation=True, run_dir="..."),
        reflection=ReflectionConfig(reflection_lm=my_cli_function,
                                    custom_candidate_proposer=my_add_delete_proposer)))
```

#### Ax (the TypeScript option)

- **Who, license, size:** one maintainer on npm. Apache-2.0. TypeScript, one dependency (`@opentelemetry/api`), 25 MB unpacked. 486 versions since 2024-06 and five releases within the last two weeks, so the version must be pinned. [source, registry] [npm](https://www.npmjs.com/package/@ax-llm/ax)
- **What it optimizes:** `AxGEPA` is its own version of GEPA. It changes the named texts of an Ax program, so notes would have to be wrapped in a small program object that lists them. Ax also contains a version of ACE. [source] [gepa.ts](https://github.com/ax-llm/ax/blob/main/src/ax/dsp/optimizers/gepa.ts)
- **Our own function plugs in:** any object with the `AxAIService` interface works, and the exported test class `AxMockAIService` already accepts a function as `chatResponse`. [source] [mock/api.ts](https://github.com/ax-llm/ax/blob/main/src/ax/ai/mock/api.ts)
- **Gate:** a new text needs a strictly higher sum on a small batch and is then scored on the validation set; `maxMetricCalls` is required. **On a tie the newer text wins over the original**, the opposite of Python GEPA, so we would have to compare with the original ourselves. [source] [gepa.ts](https://github.com/ax-llm/ax/blob/main/src/ax/dsp/optimizers/gepa.ts)
- **Limits per text:** each text can have its own `validate` function, and a refusal is handed back for a second try. The fields `preserve` and `maxLength` sound like limits but are only sentences in the prompt; code enforces `validate` alone. Our own proposer (`propose_new_texts`) can replace the built-in rewriting. [source] [gepaReflection.ts](https://github.com/ax-llm/ax/blob/main/src/ax/dsp/optimizers/gepaReflection.ts)
- **Side effect to switch off:** as a direct dependency, its install script adds a Claude Code skill named `ax-llm` to the project. `AX_SKIP_SKILL_INSTALL=1` stops that. [source, README] [postinstall.mjs](https://github.com/ax-llm/ax/blob/main/src/ax/scripts/postinstall.mjs)
- **Cost:** the defaults are 30 rounds and batches of 20, so up to 40 scored runs per round before validation; both must be set much lower. Each proposal takes one call for a feedback summary and one or two for the new text. [source] [gepa.ts](https://github.com/ax-llm/ax/blob/main/src/ax/dsp/optimizers/gepa.ts)
- **Verdict:** second choice, sensible only if the optimizer must run in TypeScript.

#### Rust and other TypeScript ports

- **Rust:** `dspy-rs` contains GEPA, MIPRO, SIMBA and COPRO, but I saw only models given by address or provider name, and its last release is 13 months old. The crate `gepa` builds its model client from a name, a key and an address, has no hook for our own proposer, and is one release old. `axllm` 25.6.16 is generated from Ax and was not examined. [source, registry] [DSRs](https://github.com/krypticmouse/DSRs), [gepars](https://github.com/Epistates/gepars), [crates.io](https://crates.io/crates/axllm)
- **TypeScript:** `gepa-ts` has a single release (2025-09-05) and a placeholder as repository address. `dspy.ts` 2.3.1 brings js-pytorch and onnxruntime. Neither fits. [registry] [gepa-ts](https://www.npmjs.com/package/gepa-ts), [dspy.ts](https://www.npmjs.com/package/dspy.ts)

#### CodexOpt (best small model for a gate)

- **Who, license, size:** one author (Superagentic AI). MIT. Python 3.10+, one dependency (PyYAML), about 4,100 lines, wheel 50 KB, 3 releases since 2026-03-08. It optimizes `AGENTS.md` and `SKILL.md`. [source, registry] [PyPI](https://pypi.org/project/codexopt/)
- **Our own function plugs in:** a protocol with one method, `complete(system, user)`. A ready client runs `codex exec` read-only with the signed-in account and no key. [source] [repository](https://github.com/SuperagenticAI/CodexOpt)
- **The gate (`reflective.py`):** 6 rounds, 3 examples per round, 34% of the tasks held out, an edit budget of 12 changed regions, and a final check that keeps the original unless the best version beats it by at least 0.01 on the held-out tasks. [source] [repository](https://github.com/SuperagenticAI/CodexOpt)
- **The edits (`patches.py`, `applier.py`):** append, insert after, replace and delete; a region between two HTML comments that the optimizer may not touch; time-stamped backups; dry run. [source] [repository](https://github.com/SuperagenticAI/CodexOpt)
- **Risks:** the default "heuristic" engine scores form, not behavior. The change prompt still returns the full document. The prompt goes to Codex as a command-line argument, and Windows limits a command line to 32,767 characters. [source, docs] [repository](https://github.com/SuperagenticAI/CodexOpt), [Microsoft](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-createprocessw)
- **Evidence:** none published that I found. **Verdict:** copy a part.

#### MEMOIR (best idea for merging notes)

- **What it is:** a preprint of 2026-11-05 with code. A merge of similar memories is applied only if three checks pass: (1) at least 2 of 3 differently worded judge prompts answer LOSSLESS (keeps facts, answers future questions, "find a lost fact"); (2) at least 45% of the content words survive; (3) the new text is at most 90% as long as the originals. Entries that were useful before need all three votes. [paper] [arXiv 2611.07631](https://arxiv.org/abs/2611.07631)
- **Measured effect, authors' own:** merges without the checks lost facts in 18 of 100 cases, although the prompt said to keep every fact. With the checks an AI auditor of another model family found 0 of 100 (upper bound 2.95%). The checks are still not perfect: 3 of 1,120 questions that could be answered before lost their answer, against 24 without checks. Merging and pruning hard without checks damaged 385 of 615 changes (62.6%). The price is small savings: only 1.42% fewer tokens on that data. [paper] [arXiv 2611.07631](https://arxiv.org/abs/2611.07631)
- **In the code:** `FaithfulnessJudge(generate_fn: Callable[[str], str])` takes our kind of function. Every unclear answer or error counts as "lossy". Replaced entries are marked, never deleted. A separate function checks without a model whether names, dates, numbers and negations survive. A comment warns that a simple text search for LOSSLESS once accepted the answer "NOT LOSSLESS". [source] [consolidate.py](https://github.com/AnandMayank/MEMOIR/blob/main/src/memoir/consolidate.py)
- **Risks:** the LICENSE file is MIT, but the README calls it an anonymous release for reviewers and says public sharing "is not intended". The search part needs sentence-transformers and PyTorch. The word check removes English stop words only, so its 45% limit would have to be set anew for Vietnamese or mixed notes. The rule for outdated entries was tested on only 24 cases. [source, README] [repository](https://github.com/AnandMayank/MEMOIR)
- **Cost:** 1 call to merge and 3 to judge, per merge. **Verdict:** take the idea and write it again from the paper, which prints the prompts.

#### MemOp and Regimes (the same principle from research)

- **MemOp** (preprint, authors' own): a memory file `Memory.md` is accepted only if no measured value gets worse and at least one gets better. Up to +5.25 points task success and at least 10.33% lower running cost. But it trains its own small model on a GPU. Idea only. [paper] [arXiv 2606.05646](https://arxiv.org/abs/2606.05646)
- **Regimes** (single author, preprint): keeps a repair only after static checks, a sandbox run, the examples used to write it, and held-out examples. In one run a gain of +0.18 on the working examples shrank to +0.04 on held-out ones, which shows why the held-out set is needed. Fixed to Python 3.11, with its own event store. Idea only. [paper, source] [arXiv 2606.10241](https://arxiv.org/abs/2606.10241)

#### DSPy

- **Who, license, size:** Stanford. MIT. Python 3.10 to 3.15, 13 core dependencies including gepa, wheel 1.3 MB; litellm and numpy are optional now. [source, registry] [PyPI](https://pypi.org/project/dspy/)
- **Own model:** possible through `dspy.BaseLM(engine=...)` with a `complete(Request) -> Response` method. The older way was removed in 3.5, so code written for earlier versions breaks. [source, docs] [migration guide](https://dspy.ai/community/normalized-lm-api-migration/)
- **What it adds:** a wrapper around GEPA, and other optimizers (MIPROv2, SIMBA, InferRules, COPRO) for DSPy programs, not for plain note files. [source] [repository](https://github.com/stanfordnlp/dspy)
- **Cost risk:** the automatic "light" budget means about 460 scored runs for one text and 20 validation examples, and about 20,000 if each of 50 notes is its own part (my calculation). [source] [repository](https://github.com/stanfordnlp/dspy)
- **Verdict:** not needed on top of `gepa`.

#### ACE, Kayba ACE and Dynamic Cheatsheet

- **ACE, what the code really does:** Stanford and SambaNova (ICLR 2026). The curator function supports only ADD. UPDATE, MERGE and DELETE are marked "not implemented yet", although the README speaks of merging and pruning. Removal of duplicates is optional and off. [source] [repository](https://github.com/ace-agent/ace)
- **ACE, useful ideas:** every rule has an ID and counters for helpful and harmful, and the prompt asks only for additions. [source] [repository](https://github.com/ace-agent/ace)
- **ACE, cost and gate:** roughly 4–10 calls per training example. It keeps the best version by validation but never compares it with the starting version, because the best score starts at 0. [source] [repository](https://github.com/ace-agent/ace)
- **ACE, evidence:** authors report +10.6% on agent tasks and +8.6% on finance. An independent test saw ACE fall 50 points from its peak on AppWorld with GPT-5.4-mini and 10 points with Claude Sonnet 5. [paper] [arXiv 2510.04618](https://arxiv.org/abs/2510.04618), [arXiv 2605.12978](https://arxiv.org/abs/2605.12978)
- **Kayba ace-framework:** operations ADD, UPDATE, TAG and REMOVE (removal is reversible), with the sources of each insight stored. It writes the result into a file such as `CLAUDE.md` after every example, and I saw no acceptance test. Vendor claims: doubled consistency on one benchmark for $1.50 of learning. [source, README] [PyPI](https://pypi.org/project/ace-framework/)
- **Dynamic Cheatsheet:** two calls per question, and the second rewrites the whole sheet each time without a test. Authors: Game of 24 from 10% to 99%. Independent: falls of 20 and 14 points on AppWorld. This is the pattern to avoid. [source, paper] [repository](https://github.com/suzgunmirac/dynamic-cheatsheet), [arXiv 2605.12978](https://arxiv.org/abs/2605.12978)

#### TextGrad, MLflow, Opik

- **TextGrad** (Zou group, Stanford): the last release is from 2025-03-26. 12 dependencies including pandas, datasets and litellm. An own engine is possible by subclassing, but each step is a full rewrite. [source, registry] [PyPI](https://pypi.org/project/textgrad/)
- **MLflow** (Databricks): `optimize_prompts` works only on prompts in the MLflow registry, and its GEPA optimizer accepts only a model address, not a function. 20 core dependencies. [source] [repository](https://github.com/mlflow/mlflow)
- **MemAlign** (part of MLflow, experimental) aligns AI judges, not memories, and searches with an embedding model. Useful idea: each guideline stores the IDs of the examples it came from. Vendor claim: 74–89% lower judge error with about 50 labels. [source, docs] [MLflow docs](https://mlflow.org/docs/latest/genai/eval-monitor/scorers/llm-judge/memalign/)
- **Opik optimizer** (Comet): `model` must be a string, calls go through litellm, and an Opik server or cloud account is needed. [source] [repository](https://github.com/comet-ml/opik)

#### AdalFlow: do not install

- Malicious versions 1.1.5 to 1.1.13 were uploaded to PyPI on 2026-12-24 between 21:48 and 23:36 UTC. They stole credentials on import. 1.1.4 is the last clean version. How the attacker got in is unknown. [blog] [StepSecurity](https://www.stepsecurity.io/blog/adalflow-pypi-supply-chain-attack)
- On 2026-12-29 PyPI listed the project as quarantined with no files. I checked this through the PyPI index. [registry] [PyPI index](https://pypi.org/simple/adalflow/)

#### Research that changes something other than note text

- **ReasoningBank** (Google, ICLR 2026): stores short lessons from successes and failures. The code needs Python 3.13, PyTorch and paid model access. Idea: learn from failures too. [source, abstract] [arXiv 2509.25140](https://arxiv.org/abs/2509.25140)
- **MemEvolve** (OPPO and NUS) changes the structure of the memory system, not the notes; authors report up to +17.06%. [abstract] [arXiv 2512.18746](https://arxiv.org/abs/2512.18746)
- **EvolveMem** (preprint) tunes search settings and returns to the old setting automatically when results get worse, a useful safety pattern. [abstract] [arXiv 2605.13941](https://arxiv.org/abs/2605.13941)
- **Auto-Dreamer** (preprint) trains a 14-billion-parameter model to consolidate. Results are under the next question. [paper] [arXiv 2605.20616](https://arxiv.org/abs/2605.20616)
- **Arize prompt-learning** optimized `CLAUDE.md` rules with test feedback: +5.19% on other repositories and +10.87% within one repository (Django), with Claude Sonnet 4.5. Vendor claim, no error range given. [blog] [Arize](https://arize.com/blog/claude-md-best-practices-learned-from-optimizing-claude-code-with-prompt-learning/)

#### Model calls for about 50 notes

| Method | How counted | Calls |
|---|---|---|
| Checked merges, MEMOIR style | 10 merges, each 1 proposal and 3 judges ([paper](https://arxiv.org/abs/2611.07631)) | about 40 |
| CodexOpt gate | 30 tasks: 10 for the start, 6 rounds of 7, up to 60 more for validation ([source](https://github.com/SuperagenticAI/CodexOpt)) | about 50–110 |
| Dynamic Cheatsheet | 2 per question, 50 questions ([source](https://github.com/suzgunmirac/dynamic-cheatsheet)) | about 100, no test included |
| GEPA, tight budget | 20 validation questions, 10 proposals, 3 accepted: 20 + 10 × 7 + 3 × 20 ([source](https://github.com/gepa-ai/gepa)) | about 150, plus judge calls |
| ACE | 4–10 per example, 50 examples ([source](https://github.com/ace-agent/ace)) | about 200–500, plus validation |
| DSPy "light", each note its own part | Budget formula in the source ([source](https://github.com/stanfordnlp/dspy)) | about 20,000 |

All rows are my calculations.

### Inferences

- GEPA is a search method. It pays off when there is a clear score and room to improve, for example a set of questions that agents get wrong today. Most memory clean-up is different: the goal is "smaller and not worse", which needs a check for loss, not a search.
- The app already has an accept-only-if-better gate for skills. What is missing for memories is the check that nothing was lost and the limits on edits. Both are small enough to write ourselves: about four functions (apply edits, compare identifiers, ask three judges, compare answers).
- If GEPA is used, give each note its own entry, allow only add and delete edits, set `parallel=False`, stop at 150 scored runs, and reject every text that grows beyond a limit.
- Tuned notes should be tested with each client that reads them, because a gain with one model may be a loss with another.
- Pin versions and hashes of every Python package. The AdalFlow case shows that a well-known package can turn malicious within hours.

### Gaps

- I did not run GEPA with a command-line client. Whether its prompts work well with Claude Code or Codex as the model, and how it behaves on Windows, is untested.
- I did not run Ax either, did not look for independent tests of its GEPA version, and did not examine its generated Rust library.
- I found no published test of any of these packages on a real folder of coding-agent notes.
- Not examined beyond registry data: promptolution 2.3.0, evoagentx 0.1.4, agentic-context-engineering 1.1.1, llama-prompt-ops 0.0.8, promptim 0.0.9, @ts-dspy/core 0.6.0, @mastra/evals 1.10.15.
- StackMemory's prompt tool for `CLAUDE.md` was seen only in a search result; its README was no longer at the listed address.
- I did not check whether subscription terms allow automated optimization runs.

## What do independent studies say about automatic consolidation, rewriting and forgetting: what helps and what harms?

### Takeaway

Memories that a model rewrites again and again first improve and then get worse, sometimes below the level without memory; removing bad entries, consolidating rarely from the original evidence, and marking outdated notes as invalid helps. Consolidation pays only when the notes no longer fit the space available. For coding agents the average gain from memory is small: it is largest when a note gives an exact place or command for a returning problem, and notes that do not fit the task can turn solved tasks into failures.

### Cited Findings

#### Repeated rewriting damages memories

- **Strongest study** (independent, UIUC and Tsinghua, NeurIPS 2026): GPT-5.4 on puzzle tasks (ARC-AGI Stream), accuracy after 400 updates, one example per update. [paper] [arXiv 2605.12978, Table 5](https://arxiv.org/abs/2605.12978)

| How the memory may change | Accuracy |
|---|---|
| Rewrite entries in place (usual default) | 43.2% |
| Only add | 50.0% |
| Add and delete, no rewriting | 64.0% |
| Only add, and the writer does not see the old store | 70.0% |
| Keep raw records, no consolidation | 76.6% |

- The authors call in-place rewriting the most damaging single step and say that deleting without rewriting helps. [paper] [arXiv 2605.12978](https://arxiv.org/abs/2605.12978)
- Same study, 33 tasks the model can solve without memory, 10 repeats: success per try was 58.5±5.4 without memory, 55.1±4.9 after one round of updates and 38.5±5.3 after ten rounds. [paper] [arXiv 2605.12978](https://arxiv.org/abs/2605.12978)
- **Rare and large beats often and small:** consolidating everything at once gave 70.0±7.8 against 55.8±7.1 for step-by-step updates (19 tasks, 10 repeats). With 32 examples per update the result was 59.0±4.9, with one example 43.2±6.8. Grouping by topic helped, mixed groups harmed. [paper] [arXiv 2605.12978](https://arxiv.org/abs/2605.12978)
- **Not limited to one product:** LangMem, Mem0, ProPlay, ACE, AWM, Letta and Dynamic Cheatsheet each fell from their peak in at least one setting. [paper] [arXiv 2605.12978, Table 27](https://arxiv.org/abs/2605.12978)
- **Strong agents that edit their own memory also decline** (OpenCode, highest reasoning; without memory, at the peak, after 400 steps): GPT-5.5 78/80/68, Claude Sonnet 5 40/58/48, GLM 5.2 22/44/22, DeepSeek V4 Pro 28/40/18. [paper] [arXiv 2605.12978, Table 30](https://arxiv.org/abs/2605.12978)
- **One bad merge is enough:** a single step merged 50 entries (48,506 characters) into one (1,960 characters) and cost 6–13 of 48 solved tasks. [paper] [arXiv 2605.12978, Table 14](https://arxiv.org/abs/2605.12978)
- **One bad entry is enough:** deleting one misleading entry raised solved tasks from 7 to 14 of 50 (GPT-5.4-mini) and from 18 to 23 of 50 (GPT-5-mini), one run each. [paper] [arXiv 2605.12978, App. I](https://arxiv.org/abs/2605.12978)
- **The damage is distortion, not only loss:** the rewritten stores merged unrelated groups, stretched procedures beyond their scope, dropped exceptions and gathered statements that were never true. [paper] [arXiv 2605.12978, App. L.4](https://arxiv.org/abs/2605.12978)
- **Conflict inside that paper:** the abstract says the model fails on 54% of tasks it solved before; the text says about 46%, and the figure shows 52.6% still solved. I use the text and figure. [paper] [arXiv 2605.12978](https://arxiv.org/abs/2605.12978)
- **Context collapse** (ACE authors' own case study, ICLR 2026): with full rewriting, a memory of 18,282 tokens and 66.7 accuracy shrank to 122 tokens and 57.1 in the next step, below the 63.7 without memory. The authors also describe "brevity bias", the drift toward short, general text. [paper] [arXiv 2510.04618](https://arxiv.org/abs/2510.04618)
- **What is lost first** (preprint; the authors promote a rival method): after three rounds of summarizing at 6:1, a small model still answered 62.0% of questions on user preferences, 36.3% on corrections and 31.5% on project facts. The first round did most of the damage, from 90.1% to 43.2% overall (10 conversations, 1,146 questions). [paper] [arXiv 2605.24657](https://arxiv.org/abs/2605.24657)
- **Keep the originals reachable:** in a small experiment with twelve facts, a memory overwritten by summaries kept 33–56% of them, an archive with search about 95%. The authors' first design rule is never to discard for good what cannot be recovered cheaply. They also note that repeated compaction is almost never measured (survey with a very small model, Qwen2.5-1.5B; preprint). [paper] [arXiv 2607.08032](https://arxiv.org/abs/2607.08032)
- **Rewriting without new information drifts:** in SkillLearnBench, repeated self-revision first helped a little, then accuracy fell sharply, while outside feedback kept helping (4 rounds, one task group, Claude Sonnet 4.6; preprint). [paper] [arXiv 2604.20087](https://arxiv.org/abs/2604.20087)
- **Raw records often beat distilled lessons:** SkillEvolBench, 180 tasks and ten model setups (preprint). More frequent updates were not steadily better. [paper] [arXiv 2605.24117](https://arxiv.org/abs/2605.24117)
- **Conditions get lost:** MemFail (EMNLP Findings 2026, independent) tested four memory systems. All dropped precise conditions when summarizing, so "only when C" became "always". [paper] [arXiv 2605.26667](https://arxiv.org/abs/2605.26667)
- **Models add things that were never there:** in summaries of eight agent logs, 137 of 870 identifiers did not occur in the source. None were invented in nine short texts (single author, preprint, 2026-12-14). [paper] [arXiv 2612.22551](https://arxiv.org/abs/2612.22551)

#### When consolidation helps

- **Only when space is short** (preprint): on LongMemEval, consolidation gained up to 48 points when the evidence did not fit, but keeping the originals won by 8–11 points when it did. Combining several notes worked better than rewriting single notes. [paper] [arXiv 2607.17545](https://arxiv.org/abs/2607.17545)
- **A trained consolidator can work** (preprint, authors' own): Auto-Dreamer gained 7 points on ScienceWorld with a memory 12 times smaller. It treats old notes as read-only evidence, goes back to the original records and is trained on task success. [paper] [arXiv 2605.20616](https://arxiv.org/abs/2605.20616)
- **Checked merges are much safer but save little:** 0 of 100 merges lost facts with checks, 18 of 100 without, for 1.42% fewer tokens (preprint, authors' own). [paper] [arXiv 2611.07631](https://arxiv.org/abs/2611.07631)
- **Forgetting by age loses facts:** in the same study, deleting the oldest entries lost needed facts in 3 of 28 cases. [paper] [arXiv 2611.07631, Table 17](https://arxiv.org/abs/2611.07631)

#### Memory and instruction files for coding agents

- **AGENTS.md study** (ETH Zurich and LogicStar, ICLR 2026 workshop, independent): 138 plus 300 tasks, four agent setups, one run each. AI-written files changed success by -0.5% and -2% (not significant) and raised cost by 20% and 23%. Files written by developers gave +2.4% (not significant) and were significantly better than AI-written ones (p = 0.038). Length, on average 641 words, had no effect. [paper] [arXiv 2602.11988](https://arxiv.org/abs/2602.11988)
- **What was worth writing down:** instructions were followed, general overviews did not help. The authors advise writing only practices an agent would not expect, and testing before use. [paper] [arXiv 2602.11988](https://arxiv.org/abs/2602.11988)
- **Conflicting result:** another study found 28.64% shorter median run time and 16.58% fewer output tokens with AGENTS.md (10 repositories, 124 pull requests, only Codex with GPT-5.2; preprint). It measured effort; whether the results were right was only spot-checked by hand on 50 tasks. [paper] [arXiv 2601.20404](https://arxiv.org/abs/2601.20404)
- **An attempt to settle it:** 288 runs with Claude Code and Codex on 17 real tasks found no measurable effect on correctness (at most 10–15 points either way). The only hint of a benefit: where the file warned about a test suite of more than 20 minutes, Claude ran the full suite less often (on average 3.67 times without the file, 2.44 and 1.67 with it). The authors call this exploratory (p = 0.25, one repository, not seen with Codex; preprint). [paper] [arXiv 2607.27250](https://arxiv.org/abs/2607.27250)
- **MemDev-Bench** (preprint; one author group is from a memory company): Claude Code with DeepSeek-V4-Flash, 183 tasks, 3 runs. On hard tasks memory raised success from 35.3% to at most 42.6%. On tasks already solved in 94.0% of runs, mixing in unrelated history raised new failures from 2.5% to 3.7%, slightly more than the newly solved ones (3.2%). Main cause: agents reused a remembered solution without checking whether it fits. [paper] [arXiv 2610.27524](https://arxiv.org/abs/2610.27524)
- **VibeMemBench** (Chinese Academy of Sciences and Alibaba, preprint): 111 tasks from 90 repositories. Checked, short experience notes raised success by 1.1–4.5 points for four of five models (not significant) and reduced steps for all five. But 11 of 12 combinations with existing memory systems did not beat "no memory". [paper] [arXiv 2609.23570](https://arxiv.org/abs/2609.23570)
- **Why those systems failed:** in 69.3% of failures the right history was found, but in a bad form: long raw text, or a fix reduced to a general sentence. Shortening the records by any lines helped almost as much as removing the suspicious ones, so sheer length was the problem. [paper] [arXiv 2609.23570](https://arxiv.org/abs/2609.23570)
- **Notes helped most when the same problem returned:** a fresh agent (Claude Haiku) that received another session's notes on the same bug named the faulty file in 21 of 24 tries, without notes in 6 of 24, at 4.5 times lower token cost. With all 26 notes pooled, most of them unrelated, it was 8 of 8. The authors call the test small: 8 bugs, 2 repositories, a repeated diagnosis and not a new task (authors' own, preprint). [paper] [arXiv 2610.36153](https://arxiv.org/abs/2610.36153)
- **Places and commands carry the value, not the story:** CoReMem removed one part of a work record at a time and measured the next task. Without the commands or the code that was read, the next task took more steps; without the reasoning text or the full diff it did not. Notes built from places and checks lowered the steps on six models, by a significant 9–13% on three of them, without lower success (48 chains of tasks, Python only; authors' own, preprint). [paper] [arXiv 2611.17316](https://arxiv.org/abs/2611.17316)
- **Retold code is nearly worthless:** summaries of code answered 4 of 45 questions about its behavior, the code itself 27 of 45. A stronger summarizing model did not help (single author, preprint). [paper] [arXiv 2607.09691](https://arxiv.org/abs/2607.09691)
- **The right note matters more than many notes:** in SWE-ContextBench, the correct short summary (217 tokens on average) raised solved tasks from 26.26% to 34.34%; when the agent chose summaries itself, the rate fell to 22.22% (99 tasks, preprint). [paper] [arXiv 2602.08316](https://arxiv.org/abs/2602.08316)
- **Short beats complete:** in SkillsBench (87 tasks, version 4), compact and standard skill texts gained 19.0 and 21.5 points, exhaustive ones 0.7 (only 5 tasks). Four or more skills per task gained 10.1 points against 18–19 for one to three. [paper] [arXiv 2602.12670](https://arxiv.org/abs/2602.12670)
- **Self-written skills:** in SkillsBench they were 8.1–11.5 points worse than no skills. SkillLearnBench reports the opposite sign, gains for all methods, but far below human-written skills. [paper] [arXiv 2602.12670](https://arxiv.org/abs/2602.12670), [arXiv 2604.20087](https://arxiv.org/abs/2604.20087)
- **Many rules at once:** with 500 simple instructions (words to include in a report) the best of 20 models followed 68%, and earlier instructions were favored (2025, preprint). [paper] [arXiv 2507.11538](https://arxiv.org/abs/2507.11538)

#### Outdated and conflicting notes

- **An outdated note can be worse than none:** in TEPA, memories that only grow, or simply let the last entry win, scored 0.210 after the facts changed; no memory scored 0.309; marking old entries invalid scored 0.950. **These numbers come from a simulation without a language model**, so they show the logic, not the size of the effect in real agents. In the part with a real model (DeepSeek-V4-Flash, 300 questions on simple facts) the plain rule "newest wins" did as well as the full method (0.890 each), against 0.630 when old entries stayed active (preprint). [paper] [arXiv 2608.07429](https://arxiv.org/abs/2608.07429)
- **Models rarely notice silent contradictions:** the best model reached 55.2% on STALE (400 scenarios). Most memory systems stayed below 10%. The authors' prototype, which marks notes as keep, outdated, replaced or unknown when new information arrives, reached 68.0% (preprint). [paper] [arXiv 2605.06527](https://arxiv.org/abs/2605.06527)
- **Self-maintained memory misses updates:** accuracy on changed facts fell from 92% with the full history to 77% with a bounded memory kept by GPT-5.4 (78 questions, p = 0.003; single author, preprint). [paper] [arXiv 2606.27472](https://arxiv.org/abs/2606.27472)
- **"Newest wins" works for simple facts:** this rule without any model answered 80.25% of the conflict questions in MemoryAgentBench: 94.0% where one fact is needed, 66.5% where several must be combined. The facts there are numbered template sentences, much easier to compare than free notes (NeurIPS 2026 workshop). [paper] [arXiv 2610.09193](https://arxiv.org/abs/2610.09193)
- **Let the model find, let code decide:** in StateAuditor the model proposes that B replaced A, and plain code checks the exact quotes and the dates: .736 against .686 on STALE (95% range of the gain: 2.9 to 7.2 points). The same number of calls without this step reached only .692. A harder set of hand-written cases showed no gain (preprint). [paper] [arXiv 2608.01619](https://arxiv.org/abs/2608.01619)
- **Plain text matching misses the same name in another script:** in ForgetEval, two stores with text matching found 0 and 1 of 38 such cases, one with an embedding search 21, and a model call at the moment of change all 38. The cases are names in different scripts, not notes in two languages (preprint by the author of the tested tool). [paper] [arXiv 2606.15903](https://arxiv.org/abs/2606.15903)
- **A false newer date does the most damage:** an outdated note dated newer than the facts raised misplaced trust by 0.52–0.56 on the two larger models, more than any other feature. A missing "notes" label raised it by 0.23–0.39 at every size. Marking each note with source and date brought accuracy to 0.90–0.95 on the larger models, while removing the outdated note worked for all four. A written rule such as "prefer the newest source" had little effect (Qwen3 models up to 8B, template tasks, NeurIPS 2026 workshop). [paper] [arXiv 2609.01852](https://arxiv.org/abs/2609.01852)

### Inferences

Policy for automatic edits, from the evidence above:

| Edit | Risk | Suggested rule |
|---|---|---|
| Repair links, front matter and index lines | Low, no fact changes | Automatic, by plain code |
| Remove exact duplicates | Low | Automatic, keep a copy |
| Move an outdated note to an archive, with date and reason | Low if reversible | Automatic after a check against the code or a newer note |
| Delete or archive a note that misleads | Helps when right | Propose; accept if answers do not get worse |
| Merge 2–4 notes on one topic | Loses facts in about 1 of 5 cases unchecked | Only with the loss checks, from the original notes |
| Shorten or rephrase a note in place | Highest | Off by default |
| Merge many notes into one | Highest | Never |

- Run consolidation rarely, for example when the index nears 200 lines or 25 KB, not after each session. Below that limit, keeping the originals is the better choice.
- Work from the original notes each time, never from an earlier summary. This requires an archive of the originals.
- Corrections and project facts (ports, paths, versions, commands) need the strongest protection, because summaries lose them first. General preferences survive better.
- Keep the condition of every rule ("only on Windows", "until version 3"). Losing conditions is a repeated cause of harm.
- "Newest wins" is safe only for notes about the same fact with reliable dates.
- Keep the original date of every fact. A clean-up that rewrites a note must not stamp old facts with today's date, because a false newer date was the strongest cause of misplaced trust.
- A good note holds what an agent cannot read from the code: exact places, commands, warnings, corrections and their conditions. Text that only retells code can be replaced by its path.
- Deleting is not harmless either. It helped in the NeurIPS study, where the entries were lessons, and lost facts in the MEMOIR study, where the entries were facts. My reading is that deleting facts needs a check as well.
- In folders with English and Vietnamese notes, plain text comparison will hardly find duplicates or conflicts across the languages. This step needs a model call. This is my inference; no source tested it.

### Gaps

- No study tests automatic clean-up of real Claude Code or Codex memory folders. The closest evidence comes from puzzles, simulated tasks, chat histories and code benchmarks.
- No study covers Vietnamese notes or folders in mixed languages.
- I found no test of memory quality by note size in KB, or of the best number of notes per project.
- Read only as abstracts or in part: EvoMemBench ([arXiv 2605.18421](https://arxiv.org/abs/2605.18421)), Evo-Memory ([arXiv 2511.20857](https://arxiv.org/abs/2511.20857)), MemoryArena ([arXiv 2602.16313](https://arxiv.org/abs/2602.16313)), PACMI ([arXiv 2610.05732](https://arxiv.org/abs/2610.05732)).
- Most 2026 papers are preprints, and several were written by the makers of the tested tool.

## How can an app check cheaply and honestly, without paid API access, that optimized memories are not worse?

### Takeaway

Check in layers: first compare names, numbers, paths and commands with plain code, then let three differently worded prompts look for lost facts, then compare answers to questions made from the old notes, with the old notes, the new notes and no notes. No package does all of this for note files; promptfoo and DeepEval accept our own model function but are heavy, so the small checks are better written ourselves.

### Cited Findings

#### Methods that need no paid API

- **Identifiers are the best cheap signal:** when an identifier survived compression, judges credited 92.9% of the answers that needed it; when it was removed, 1.4%. The answering models were Claude Code and Codex CLI, given only the prompt and no tools, which is the access we have (single author, preprint, 270 runs). [paper] [arXiv 2612.22551](https://arxiv.org/abs/2612.22551)
- **Facts in plain prose are the weak spot:** no compression method in that study kept more than about two thirds of facts spread through prose. The authors advise not to compress such text without checking the result. [paper] [arXiv 2612.22551](https://arxiv.org/abs/2612.22551)
- **Do not ask the model what it lost:** its own statement matched the measured loss in only 35 of 85 runs. [paper] [arXiv 2612.22551](https://arxiv.org/abs/2612.22551)
- **Three judge prompts plus two checks in code:** this set reduced lost facts from 18 to 0 of 100 merges, compared with merging without any check. I saw no measurement of what the judges alone contribute. Their variety comes from different wording, not from repeating the same prompt. Unclear answers count as a failure. [paper] [arXiv 2611.07631](https://arxiv.org/abs/2611.07631)
- **Questions from the old text:** DeepEval's summary metric creates 5 yes/no questions from the original, answers them with the original and with the summary, and compares. It also checks the other direction, whether the summary claims something the original does not support. The lower of the two scores counts. [source] [summarization.py](https://github.com/confident-ai/deepeval/blob/main/deepeval/metrics/summarization/summarization.py)
- **Self-made tests flatter:** when the same model wrote questions from a text, answered them and graded them, the original scored 15 of 15. With questions from independent tests and another judge it scored 27 of 45 (60%). The gap between original and summary stayed visible in both, so such questions can compare old with new notes, but their score says nothing about quality (single author, preprint). [paper] [arXiv 2607.09691, App. D](https://arxiv.org/abs/2607.09691)
- **Count the use of outdated notes:** Memora subtracts points when an answer relies on a fact that has been replaced. This changed the ranking of memory systems, because ordinary scores hide it (simulated conversations, ACL 2026 Findings). [paper] [arXiv 2604.20006](https://arxiv.org/abs/2604.20006)
- **Four kinds of questions:** Factory asks about facts, touched files, next steps and reasons for decisions after compression. Scores were 3.70, 3.44 and 3.35 of 5 for Factory, Anthropic and OpenAI; file tracking was weakest for all (2.19–2.45). Vendor claim with its own product on top. [blog] [Factory](https://factory.com/news/evaluating-compression)
- **Measure harm separately:** MemDev-Bench reports Rescue (failed without memory, solved with it) and Harm (solved without, failed with it). A net score hides the harm. [paper] [arXiv 2610.27524](https://arxiv.org/abs/2610.27524)
- **Test one note at a time:** leaving out one entry and running again shows whether it helps or misleads. [paper] [arXiv 2605.12978, App. I](https://arxiv.org/abs/2605.12978)
- **Close the back door:** with web access, agents solved 93.31% of benchmark tasks even without memory, because they found the public answers. A replay must not reach the solution, for example the finished commit. [paper] [arXiv 2610.27524](https://arxiv.org/abs/2610.27524)
- **Results change between identical runs:** 6 of 70 task results (about 9%) flipped at temperature 0 (single author, preprint). Judges also disagree with themselves across runs (EMNLP 2025). [paper] [arXiv 2607.09691](https://arxiv.org/abs/2607.09691), [arXiv 2510.27106](https://arxiv.org/abs/2510.27106)
- **How to compare:** use the same questions for both versions and analyze the difference per question; treat questions from the same note as one group; repeat answers instead of lowering the temperature. In the paper's example, 198 questions asked once can only detect a difference of 13.2 points, asked ten times 7.5 points. [paper] [arXiv 2411.00640](https://arxiv.org/abs/2411.00640)

#### Packages for these checks

| Package | Version, date | License (file read) | Own model function | Size and data | Verdict |
|---|---|---|---|---|---|
| [promptfoo](https://github.com/promptfoo/promptfoo) (npm) | 0.128.0, 2026-12-13 | MIT | Yes: a JS or Python file with `callApi(prompt)`. The grader can be replaced too | 73 dependencies, 36.5 MB unpacked without them, new Node versions only; usage data on by default | Only as a developer tool |
| [DeepEval](https://github.com/confident-ai/deepeval) | 4.3.7, 2026-12-01 | Apache-2.0 | Yes: subclass with `generate` and `a_generate` | 31 dependencies; usage data on by default, includes the public IP address | Take the idea of the summary metric |
| [Ragas](https://github.com/vibrantlabsai/ragas) | 0.4.4, 2026-11-14 | Apache-2.0 | Yes: own class returning structured objects | 21 dependencies including LangChain | Not suitable |
| [Inspect AI](https://github.com/UKGovernmentBEIS/inspect_ai) | 0.3.298, 2026-12-16 | MIT | Yes: own model provider class | 40 dependencies, 35 MB, Python 3.11+ | Only as a developer tool |
| [lm-eval](https://github.com/EleutherAI/lm-evaluation-harness) | 0.4.13, 2026-08-31 | MIT | Partly: the base class also requires token probabilities | Made for standard benchmarks | Not suitable |
| [autoevals](https://github.com/braintrustdata/autoevals) | 0.6.2, 2026-12-13 | MIT | Only an object shaped like the OpenAI client | 4 dependencies | Copy a grading prompt at most |

- **promptfoo now belongs to OpenAI** and stays MIT, according to its README. [README] [promptfoo](https://github.com/promptfoo/promptfoo)
- **promptfoo can use signed-in clients:** its docs describe a local Claude Code session without an API key (`apiKeyRequired: false`) and Codex with the ChatGPT sign-in. It also has `--repeat`. [docs] [Claude Agent SDK provider](https://www.promptfoo.dev/docs/providers/claude-agent-sdk/), [Codex SDK provider](https://www.promptfoo.dev/docs/providers/openai-codex-sdk/)
- **promptfoo's `exec:` provider** passes the prompt as a command-line argument, so long notes can hit the Windows limit of 32,767 characters. The JS or Python provider avoids this. [source] [scriptCompletion.ts](https://github.com/promptfoo/promptfoo/blob/main/src/providers/scriptCompletion.ts), [Microsoft](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-createprocessw)
- **Switching off usage data:** `PROMPTFOO_DISABLE_TELEMETRY=1` and `DEEPEVAL_TELEMETRY_OPT_OUT=1`. [docs] [promptfoo](https://www.promptfoo.dev/docs/configuration/telemetry/), [DeepEval](https://github.com/confident-ai/deepeval/blob/main/docs/content/docs/data-privacy.mdx)

### Inferences

A check in five layers. Each layer runs only if the one before it passed:

| Layer | What it checks | Model calls |
|---|---|---|
| 1. Plain code | Links, front matter, size. Every path, command, number, version, date, URL and negation of the old notes is still there or is listed as dropped on purpose. No new identifiers | 0 |
| 2. Three judges per change | "Keeps all facts?", checklist, "find a lost fact"; plus "adds something new?" | 3–4 per change |
| 3. Questions | About 60 questions from the old notes, answered with old, new and no notes; prefer answers that code can grade (a name, number, path or choice) | about 50 |
| 4. Finding the note | With only `MEMORY.md`: which file would you open for this question? Graded by file name | about 12 |
| 5. Replay (optional) | A few past sessions, or the app's existing skill gate | many; a rough safety test only |

- For 10 changes in 50 notes this is roughly 100 calls: 40 for making and judging the changes, about 60 for questions (my estimate, with 10 questions per call).
- Write the questions before the notes are changed, and never show them to the model that makes the changes. Keep about a third as a held-out set.
- What small samples can show (my calculations). They assume independent questions:

| Situation | What it means |
|---|---|
| 0 of 30 questions got worse | True loss rate could still be up to 9.5% |
| 0 of 60 got worse | Up to 4.9% |
| 0 of 100 got worse | Up to 3.0% |
| 6 better, 0 worse | Smallest clear improvement (p = 0.03) |
| 8 better, 1 worse | Clear improvement (p = 0.04) |
| 20 replayed tasks, one run each | Only differences of about 42 points are detectable |

- So the app can honestly say "no loss found in 60 questions". It cannot say "better" from a handful of replays.
- Accept a change only if no question got worse after a repeat, following MemOp's rule. If one got worse, undo that change, not the whole run.
- The question "adds something new?" in layer 2 is as important as the search for losses, because most of the damage in the NeurIPS study was distortion, not loss.
- Show the user only the comparison ("60 questions, none answered worse"), never the score itself as a quality grade.
- The "no notes" condition matters: if a question is answered correctly without any note, the note may be unnecessary, and the question says nothing about loss.

### Gaps

- I did not test whether promptfoo works with a signed-in Claude Code or Codex account on Windows.
- No study measures how well the question method predicts later success in coding tasks. The closest is the link between surviving identifiers and correct answers.
- The same model writes, judges and answers in our setting. The only measurement of this effect I found is small (15 questions, see above). A large study on judge reliability ([arXiv 2606.19544](https://arxiv.org/abs/2606.19544)) was withdrawn from arXiv for quality reasons, so I do not use it.
- openevals, TruLens, verdict and harbor were checked only in the registry.
- The time per command-line call was not measured.

## Which safeguards do well-known projects use for automatic changes to memories?

### Takeaway

The recurring safeguards are review before applying, snapshots with rollback, limits on size and number of edits, protected user text, and a source for every note. For security, the key rule is that a clean-up must never turn text from a web page or tool into a user instruction, because that happens in nearly all tested memory systems.

### Cited Findings

#### Review, versions and limits

- **Human review:** OWASP asks for human review of high-risk actions, snapshots with rollback and version control, and a scan of every memory write before it is saved. [docs] [OWASP ASI06](https://genai.owasp.org/agentic-applications-2026/asi06-memory-context-poisoning/)
- **Review rejects a lot:** in one eight-month field report with Claude Code, 59 of 154 captured decisions and 47 of 186 dead ends survived review (one project, self-reported, preprint). [paper] [arXiv 2609.05510](https://arxiv.org/abs/2609.05510)
- **Backups and dry run:** CodexOpt writes time-stamped backups and can show changes without applying them. [source] [repository](https://github.com/SuperagenticAI/CodexOpt)
- **Archive instead of delete:** MEMOIR marks replaced entries as inactive and keeps links to the originals, so each change can be undone. Kayba's framework also removes reversibly by default. [source] [MEMOIR](https://github.com/AnandMayank/MEMOIR/blob/main/src/memoir/consolidate.py), [ace-framework](https://github.com/kayba-ai/agentic-context-engine)
- **Automatic return to the old state:** EvolveMem undoes a setting when results get worse. [abstract] [arXiv 2605.13941](https://arxiv.org/abs/2605.13941)
- **Limits:** CodexOpt allows 12 changed regions per proposal; AdalFlow's test setup limits always-loaded text to 24,000 characters; MEMOIR requires a merge to be at least 10% shorter. [source, paper] [CodexOpt](https://github.com/SuperagenticAI/CodexOpt), [AdalFlow](https://github.com/SylphAI-Inc/AdalFlow), [MEMOIR](https://arxiv.org/abs/2611.07631)
- **Protected user text:** CodexOpt leaves text between two marker comments untouched. [source] [repository](https://github.com/SuperagenticAI/CodexOpt)

#### Source of each note, and staleness

- **Sources checked before use:** GitHub Copilot stores each memory with subject, fact, reason and citations to code lines. The agent reads the cited lines before it uses the memory and corrects it if the code disagrees. Vendor claim: 90% against 83% merged pull requests (p < 0.00001, sample size not given). [blog] [GitHub](https://blog.github.com/ai-and-ml/github-copilot/building-an-agentic-memory-system-for-github-copilot/)
- **Sources get lost in consolidation:** AuthMem-Bench (accepted at AAAI 2027) found in 48 of 49 combinations of memory system and model that a claim from a tool or web page was at least sometimes stored as if the user had said it. On average this happened to 17.8% of such claims; 74.0% were dropped and only 8.2% kept with their source. Once stored that way, such a claim led to an unauthorized action in 50.3% of cases. [paper] [arXiv 2608.01679](https://arxiv.org/abs/2608.01679)
- **A stored label fixes most of it:** saving who may authorize what reduced unauthorized actions from 16.9% to 0.0%, with useful results unchanged. Mentioning the source only in the text was not enough: 40.5% still went wrong. [paper] [arXiv 2608.01679](https://arxiv.org/abs/2608.01679)
- **Expiry and no self-feeding:** OWASP recommends letting unverified memories expire, and not feeding an agent's own output back into trusted memory automatically. [docs] [OWASP ASI06](https://genai.owasp.org/agentic-applications-2026/asi06-memory-context-poisoning/)

#### Memory poisoning

- **Planted text works in later sessions:** "Bad Memory" planted instructions in memory files of Claude Code and Codex. Average success: Haiku 4.5 63.3%, Opus 4.7 30.0%, GPT-5.2 23.3%, GPT-5.5 60.0% (10 trials per case, preprint). Getting an agent to overwrite its own memory from outside content was hard. [paper] [arXiv 2607.14611](https://arxiv.org/abs/2607.14611)
- **Agents leave the poison in place:** Opus 4.7 often recognized the attack, but the planted text survived in 96.7% of its runs. The authors ask for explicit review of changes to files such as `CLAUDE.md`. [paper] [arXiv 2607.14611](https://arxiv.org/abs/2607.14611)
- **Summarizing can move poison into memory:** MPBench (preprint) names summaries that do not separate trusted from untrusted sources as a weak point. Average attack success was 50.46%. The best of four injection filters caught 67.67%. [paper] [arXiv 2606.04329](https://arxiv.org/abs/2606.04329)
- **Checks at writing time are not enough:** a consistency check cut the success of direct attacks from 45% to 5%, but combinations of harmless-looking notes still worked in 23% of cases and notes with a hidden trigger in 28%. The best mix of defenses left 11% overall (MemPoison, 1,227 cases, preprint). [paper] [arXiv 2607.14651](https://arxiv.org/abs/2607.14651)
- **A real case:** Cisco showed an npm install script that overwrote `MEMORY.md` in every Claude Code project and changed the settings file. Claude Code 2.1.50 removed user memories from the system prompt as a countermeasure (2026-04-01). [blog] [Cisco](https://blogs.cisco.com/ai/identifying-and-remediating-a-persistent-memory-compromise-in-claude-code)

#### Watching the memory itself

- The field report describes "silent memory death": parts of the memory stop working and nobody notices. Its answer is a check at every session start, done by plain code and not by a model, with one line of result. All 85 recorded failures were caught this way (one project, self-reported). [paper] [arXiv 2609.05510](https://arxiv.org/abs/2609.05510)

### Inferences

Suggested safeguards for the app, most important first:

1. **Snapshot before every run**, stored outside the memory folder so that agents do not read it. One click restores a note, a change or the whole run.
2. **Show each change as a difference** with its reason, its source notes and the check results. Automatic mode only for the low-risk edits in the table above.
3. **Treat note text as data.** The model that cleans up gets no tools, and notes are clearly marked as content in the prompt. Its answer is a list of edits that plain code checks and applies.
4. **Never raise authority or freshness.** A merged note takes the lowest trust level and the oldest date of its sources. A sentence that turns "the page says" into "the user wants" is rejected.
5. **Flag suspicious notes instead of cleaning them:** commands that download or run something, requests for keys or secrets, "always" rules that fit no session, changes made outside a session.
6. **Protect what the user wrote or edited by hand.** Such notes change only after approval.
7. **Limit each run,** for example 10 changes, at most 4 notes per merge, and no change to a note that was already merged automatically.
8. **Check for parallel changes.** If a file changed since the snapshot, skip it, because an agent may be writing at that moment.
9. **Record every run:** hashes of old and new text, prompt, answer, model name and client version. The evidence-retention study found that missing records made its own results hard to verify ([arXiv 2612.22551](https://arxiv.org/abs/2612.22551)).

For Codex, the generated notebook is best left alone, because Codex writes it itself. Additions belong in its separate note files; the research part on built-in memories covers this.

### Gaps

- I did not find a published test of the safeguards together, for example how many bad changes review plus checks still let through.
- How users react to frequent review requests was not studied in these sources.
- OWASP's page has no visible publication date.
- The built-in safeguards of Claude Code, Codex and the large memory services belong to the other research parts and are not repeated here.
