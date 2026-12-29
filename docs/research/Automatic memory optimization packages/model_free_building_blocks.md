# Model-free building blocks that find what is wrong in memory notes

State: 2026-12-29. MB = 1,000,000 bytes. Behind each claim stands where it was read: (card) model card or file list on Hugging Face; (source) source code, license file, README or package registry; (paper); (raw) raw benchmark result file; (search) seen only in search results or news text; (own) own measurement or arithmetic on one Windows 11 computer, made with small own scripts, read-only, on 42 real memory notes of one project (67 KB, all in English). No model was downloaded or run, so memory and time of the models are estimates and are marked as such.

## 1. Near-duplicates and "same subject": which small embedding models are good in English and Vietnamese, and what runs them without PyTorch?

### Takeaway

Only a static model (a table of word vectors, no neural network at run time) stays clearly below the limits, and `blink-multilingual-64M-int8` (MIT, 75.6 MB with its word list, pure Rust library) is the best of its kind for English-Vietnamese pairs. Inside Vietnamese it is weaker than plain word matching (BM25), so it has to be added to BM25 and cannot replace it; the smallest proven step up is `multilingual-e5-small` (MIT, Microsoft authors, 135 MB plus ONNX Runtime), which sits at the size limit.

### Cited Findings

**Licenses, sizes and dates (all read in the model cards and file lists)**

| Model | Provider | License of the weights | Date | Smallest usable files: model + word list | Against the limits |
|---|---|---|---|---|---|
| [blink-multilingual-64M-int8](https://huggingface.co/minishlab/blink-multilingual-64M-int8) | Minish (two developers) | MIT | 2026-11-24, changed 2026-12-08 | 64.0 + 11.6 = **75.6 MB** | fits |
| [static-similarity-mrl-multilingual-v1](https://huggingface.co/sentence-transformers/static-similarity-mrl-multilingual-v1) | Sentence Transformers / Hugging Face | Apache-2.0 | 2024-10-25 | ONNX int8 108.4 + 2.6 = 111 MB | fits, weaker |
| [potion-multilingual-128M](https://huggingface.co/minishlab/potion-multilingual-128M) | Minish | MIT | 2025-05-22 | 512.4 + 18.6 MB (no official int8 file) | replaced by blink |
| [granite-embedding-97m-multilingual-r2](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2) | IBM | Apache-2.0 | 2026-04, changed 2026-12-02 | ONNX int8 98.2 + 25.3 = 123.5 MB | just fits, runtime not counted |
| [paraphrase-multilingual-MiniLM-L12-v2](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2) | Sentence Transformers | Apache-2.0 | 2022, files changed 2026-01-28 | ONNX int8 118.5 + 9.1 = 127.6 MB | at the limit |
| [multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small) | Microsoft authors | MIT | 2023-06-30, files changed 2026-04-02 | ONNX int8 118.3 + 17.1 = 135.4 MB | at the limit |
| [bekko-embedding-v1-a8m](https://huggingface.co/hotchpotch/bekko-embedding-v1-a8m) | one developer (Y. Tateno) | MIT | 2026-07-07 | ONNX 130.1 + 34.4 = 164.5 MB | over the limit |
| [harrier-oss-v1-270m](https://huggingface.co/microsoft/harrier-oss-v1-270m) | Microsoft | MIT | 2026-03-30 | 536.2 + 33.4 MB, no ONNX file | too large |
| [embeddinggemma-2](https://huggingface.co/google/embeddinggemma-2) | Google | Apache-2.0 | 2026-09-14 | [4-bit ONNX](https://huggingface.co/onnx-community/embeddinggemma-2-ONNX) 174.0 + 32.2 = 206 MB | too large; best "big" option |
| [embeddinggemma-300m](https://huggingface.co/google/embeddinggemma-300m) | Google | Gemma terms, access on request | 2025-07 | 4-bit ONNX 196.7 MB | license and size fail |
| [granite-embedding-311m-multilingual-r2](https://huggingface.co/ibm-granite/granite-embedding-311m-multilingual-r2) | IBM | Apache-2.0 | 2026-04 | 313.4 + 33.4 MB | too large |
| [gte-multilingual-base](https://huggingface.co/Alibaba-NLP/gte-multilingual-base) | Alibaba | Apache-2.0 | 2024 | 610.8 MB | too large |
| [Qwen3-Embedding-0.6B](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B) | Alibaba | Apache-2.0 | 2025-06 | 1,191.6 MB | too large |
| [bge-m3](https://huggingface.co/BAAI/bge-m3) | BAAI | MIT | 2024 | 2,266.8 MB | too large |

- Ruled out by license: [jina-embeddings-v5-text-nano](https://huggingface.co/jinaai/jina-embeddings-v5-text-nano) (CC-BY-NC-4.0), [LFM2.5-Embedding-350M](https://huggingface.co/LiquidAI/LFM2.5-Embedding-350M) and [Nemotron-3.5-Embed-1B](https://huggingface.co/nvidia/Nemotron-3.5-Embed-1B-BF16) (both "other"). [pplx-embed-v1-0.6b](https://huggingface.co/perplexity-ai/pplx-embed-v1-0.6b) is MIT but has 0.6 billion parameters. (card)

**Quality with Vietnamese (raw MTEB result files, values times 100; higher is better)** — [results repository](https://github.com/embeddings-benchmark/results)

"Find passage": the right passage for a question (Belebele, MLQA). "Find translation": Flores. "Agree or contradict": XNLI Vietnamese, average precision, where 50 is about a coin toss. The last two columns are English.

| Model | Belebele vi→vi | en→vi | vi→en | MLQA vi→vi | en→vi | vi→en | Flores en→vi | XNLI vi | STS en | Duplicate questions en |
|---|---|---|---|---|---|---|---|---|---|---|
| BM25 (no model) | **90.2** | 34.9 | 37.1 | **64.0** | 35.4 | 29.0 | – | – | – | – |
| blink-64M | 81.2 | 67.6 | 72.0 | 50.3 | 44.9 | 48.0 | 98.7 | 63.1 | 79.2 | 92.9 |
| potion-128M | 72.5 | 54.9 | 59.4 | 37.3 | 28.5 | 30.9 | 81.4 | 60.9 | 71.8 | 91.1 |
| static-similarity-mrl | 66.6 | 49.7 | 56.5 | 35.0 | 31.2 | 37.0 | 97.3 | 65.3 | 79.9 | 92.1 |
| multilingual-e5-small | 90.9 | 75.5 | 82.2 | 63.3 | 51.5 | 53.6 | 99.3 | 71.6 | 83.6 | 93.6 |
| granite-97m | 85.8 | 75.8 | 81.7 | 52.5 | 48.7 | 54.2 | 93.1 | 61.0 | 77.9 | 95.2 |
| multilingual MiniLM-L12 | 82.7 | 79.7 | 80.3 | 45.4 | 46.7 | 47.5 | 99.2 | 81.1 | 84.4 | 91.2 |
| bekko-a8m | 91.8 | 82.6 | 85.4 | 62.2 | 56.4 | 60.5 | 98.3 | 65.3 | 84.5 | 96.3 |
| harrier-270m | 90.4 | 86.4 | 89.1 | 58.6 | 54.8 | 60.9 | 100 | 79.4 | 87.3 | 96.5 |
| embeddinggemma-2 | 94.3 | 92.4 | 92.8 | 67.4 | 65.1 | 68.6 | 99.5 | 76.2 | 87.5 | 96.5 |
| bge-m3 | 93.2 | 90.7 | 90.5 | 67.8 | 66.3 | 65.6 | 99.7 | 79.9 | 84.9 | 97.3 |

- Search in Vietnamese on small collections (MNanoBEIR-vi, nDCG@10 times 100): BM25 46.2, granite-97m 51.7, multilingual-e5-small 52.3, harrier-270m 52.9, bekko-a8m 53.7, bge-m3 57.0, embeddinggemma-300m 58.0 — [Bekko paper, appendix G](https://arxiv.org/html/2607.25180v1) (paper). In a second source with another BM25 program: BM25 48.7, blink 41.1, shimmer-multilingual 48.2 — [shimmer card](https://huggingface.co/minishlab/shimmer-multilingual) (card).
- Mean over all 131 tasks of the multilingual MTEB: blink 51.6, potion-128M 47.7, static-similarity-mrl 46.9 — [blink card](https://huggingface.co/minishlab/blink-multilingual-64M-int8) (card, all static models cut to 256 numbers); multilingual-e5-small 56.4, granite-97m 51.9, bekko-a8m 56.7, harrier-270m 66.6, bge-m3 59.6 — [bekko card](https://huggingface.co/hotchpotch/bekko-embedding-v1-a8m) (card). An aggregator shows 54.23 for blink instead of 51.60; the difference is unexplained — [codesota](https://www.codesota.com/embedding-models/minishlab-blink-multilingual-64m) (search).
- Clustering by subject is the weak side of blink in Vietnamese: 22.6 on SIB200 Vietnamese, against 28.4 for the older potion-128M, 36.9 for multilingual-e5-small and 41.4 for granite-97m — [results repository](https://github.com/embeddings-benchmark/results) (raw).
- Vietnamese test sets translated by machine: multilingual-e5-small reaches 91.7 on duplicate questions and 78.1 on sentence similarity; bge-m3 96.5 and 81.2; potion-128M 86.4 and 68.4; static-similarity-mrl 83.7 and 65.9 — [results repository](https://github.com/embeddings-benchmark/results) (raw). The benchmark is described in [VN-MTEB](https://arxiv.org/abs/2507.21500) (paper, Findings of EACL 2026): 41 data sets in 6 task types; mean of multilingual-e5-small 60.7, bge-m3 64.9. It has no values for blink, granite, harrier or embeddinggemma.
- For long texts word matching stays strong: on both long-text benchmarks of the paper "BM25 (hatched) beats every dense model" — [Bekko paper, figure 5](https://arxiv.org/html/2607.25180v1) (paper).

**Speed on a processor**

- Texts per second on a desktop Ryzen 9 7950X with OpenVINO, up to 512 tokens each: bekko-a8m 364, multilingual-e5-small 226, granite-97m 125, multilingual-e5-large 21. On a Raspberry Pi 5: 33, 19, 10, 1.5 — [Bekko paper, section 7.2](https://arxiv.org/html/2607.25180v1) (paper).
- Static model in Rust: 1.13 million short texts (about 104 bytes each) per second on one core and 4.93 million on all cores of an Apple M3 Pro, loaded in 30 ms; the Python version 45,000 and 134,000, loaded in 464 ms. Measured with the small English `blink-8M`, not with the multilingual model — [model2vec-rs README](https://github.com/MinishLab/model2vec-rs) and [its benchmark notes](https://github.com/MinishLab/model2vec-rs/blob/main/benches/README.md) (source).
- Int8 in static models costs almost nothing: outputs stay above 0.9997 cosine to the full version — [model2vec-rs README](https://github.com/MinishLab/model2vec-rs) (source); Mozilla measured 0.9996 for its own 8-bit format — [Mozilla/static-embeddings](https://huggingface.co/Mozilla/static-embeddings) (card).
- Int8 in models with a neural network is a risk on ARM (Apple computers): full int8 lost quality, gave no speed on x86, one int8 file returned only invalid numbers on Raspberry Pi 5 and Apple Silicon, and ONNX int8 on ARM fell to about 0.77 cosine to the original. This was measured for the bekko models — [Bekko paper, section 7.3](https://arxiv.org/html/2607.25180v1) (paper).

**Programs that run these models without PyTorch**

| Runtime | Version, date | License | What it runs | Notes |
|---|---|---|---|---|
| [model2vec-rs](https://crates.io/crates/model2vec-rs) (Rust) | 0.6.1, 2026-12-12 | MIT (license text checked; crates.io shows "non-standard" because the crate names a file instead of a code) | static models: blink, potion, shimmer | needs Rust 1.89; feature `local-only` removes every download from the program; can use a table that is already in memory without copying it ([README](https://github.com/MinishLab/model2vec-rs)) |
| [model2vec](https://pypi.org/project/model2vec/) (Python) | 0.13.0, 2026-12-12 | MIT | the same | numpy, tokenizers, safetensors, huggingface-hub, jinja2; no PyTorch |
| [ort](https://crates.io/crates/ort) (Rust) | 2.0.0-rc.15, 2026-10-19 | MIT or Apache-2.0 | every ONNX model | still a release candidate; brings ONNX Runtime along |
| [fastembed](https://crates.io/crates/fastembed) (Rust) | 8.1.2, 2026-12-25 | Apache-2.0 | ONNX models with ready lists: multilingual-e5-small, MiniLM-L12, bge-m3, embeddinggemma | built on `ort`; no granite, no blink ([README](https://github.com/Anush008/fastembed-rs)) |
| [onnxruntime](https://pypi.org/project/onnxruntime/) (Python) | 1.32.0, 2026-11-13 | MIT | every ONNX model | Windows package 16.7 MB; Microsoft |
| [candle-core](https://crates.io/crates/candle-core) (Rust) | 0.11.1, 2026-10-31 | MIT or Apache-2.0 | BERT-type models from safetensors | Hugging Face, no foreign library |
| [tract-onnx](https://crates.io/crates/tract-onnx) (Rust) | 0.23.12, 2026-12-18 | MIT or Apache-2.0 | many ONNX models | no foreign library |

**A well-known product uses the same technique**

- Firefox contains its own program part for static embeddings. The comment in the code says they are "often good enough for looking up semantically similar values" — [StaticEmbeddingsPipeline.mjs](https://github.com/mozilla-firefox/firefox/blob/main/toolkit/components/ml/content/backends/StaticEmbeddingsPipeline.mjs) (source). Its static model is Minish's English `potion-retrieval-32M`. For the search in the browsing history a model with a neural network is the default on Windows and macOS, and the static model is used on the other systems, that is Linux — [EmbeddingsGenerator.sys.mjs](https://github.com/mozilla-firefox/firefox/blob/main/toolkit/components/ml/content/nlp/EmbeddingsGenerator.sys.mjs) (source).

**Fixed similarity limits do not carry over between models**

- The E5 card says that its cosine values lie between about 0.7 and 1.0 because of the training temperature, and that only the order matters — [multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small) (card).

**Records of the four candidates that matter**

- **blink-multilingual-64M-int8** — provider: Minish; [card](https://huggingface.co/minishlab/blink-multilingual-64M-int8); license: code MIT, weights MIT; date 2026-11-24; language: Rust or Python library; size 75.6 MB; dependencies: only model2vec-rs or model2vec, which are also the only programs that can load it. Does: averages 256 stored numbers per word piece, 100+ languages including Vietnamese, trained from bge-m3 plus 64 million text pairs. Quality: tables above; the card says the int8 version "scores almost the same", but all printed numbers are of the full version. Speed: no neural network, see the speed list above. Risks: about five weeks old (int8 files; the full version is a week older), self-reported results, two-person provider, ignores word order. Verdict: **use as it is**, together with BM25.
- **multilingual-e5-small** — provider: Microsoft authors; [card](https://huggingface.co/intfloat/multilingual-e5-small); MIT for code and weights; 2023, files refreshed 2026-04-02; 118 million parameters, 384 numbers per text, at most 512 tokens, wants the prefix "query: ". Size 135.4 MB plus ONNX Runtime. Quality: overall the best Vietnamese search quality below 140 MB in the raw results. Speed: 226 texts per second on a fast desktop. Risks: total about 150 MB, int8 file is made for x86 (AVX-512 VNNI), int8 on Apple computers must be tested. Verdict: **optional higher quality**, not the default.
- **granite-embedding-97m-multilingual-r2** — provider: IBM; [card](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2); Apache-2.0; 2026-04; 384 numbers, up to 32,768 tokens, Vietnamese among the 52 languages with extra training data. Size 123.5 MB plus runtime. Quality: strong in question-to-passage search, weak in finding translations (mean 44.2) and in Vietnamese-only search. Speed: 125 texts per second. Verdict: **second choice** for the optional step; good if whole long notes must fit into one call.
- **static-similarity-mrl-multilingual-v1** — provider: Sentence Transformers / Hugging Face; [card](https://huggingface.co/sentence-transformers/static-similarity-mrl-multilingual-v1); Apache-2.0; 2024-10-25; ONNX int8 111 MB, needs an ONNX runtime. Quality: finds translations well (97.3), clearly weaker in search. Verdict: **fallback** if a better-known provider than Minish is required.

### Inferences

- The combination is needed in both directions: BM25 wins inside Vietnamese (90.2 against 81.2), the static model wins between the languages (67.6 and 72.0 against 34.9 and 37.1). (own reading of the raw table)
- Small embedding models put a sentence and its opposite close together: the values for "agree or contradict" are only 61 to 72 for blink, granite-97m, bekko-a8m and multilingual-e5-small (81 for MiniLM-L12). They find candidates for contradictions, they do not recognize them.
- blink could shrink to about 26 MB plus a shorter word list without changing results for English and Vietnamese: only 101,453 of its 220,000 word pieces are written in Latin letters, and rows of other scripts are never touched by such text (own count in the public word list, not tested with the model).
- In multilingual-e5-small the word table is 250,037 x 384 = 96 of 118 million parameters, so the same cut would help there too (own arithmetic from the [configuration file](https://huggingface.co/intfloat/multilingual-e5-small/raw/main/config.json), not tested).
- Vietnamese text must be brought to the composed Unicode form (NFC) first: the blink word list contains the composed forms (`không`, `được`), the decomposed ones are missing (own check). Rust: crate `unicode-normalization`, which the app's memory program already uses.

### Gaps

- No own run: working memory and speed of blink on Windows are not measured, and Minish publishes neither for the multilingual model.
- No independent review of blink was found; it is too new.
- No benchmark uses short technical notes in mixed English and Vietnamese. All values above come from questions, news, encyclopedia text and translations.
- For multilingual-e5-small in ONNX Runtime no published value for working memory was found.

## 2. Which libraries find duplicates and groups, which limits work for short texts, and how far does it go without an embedding model?

### Takeaway

For 5 to 300 notes no library is needed: a compiled program compares every note with every other in well under a second, so BM25 with a Unicode word splitter and a few lines of cosine code are enough. Published similarity limits differ per method and text type; safer is a rank rule ("both notes choose each other as nearest"), and pairs must not be chained into large groups.

### Cited Findings

**Candidates**

| Name, provider | License | Version, date | Language, size, dependencies | What it does | Verdict and reason |
|---|---|---|---|---|---|
| [SemHash](https://github.com/MinishLab/semhash), Minish | MIT | [0.6.1](https://pypi.org/project/semhash/), 2026-12-15 | Python; model2vec, vicinity with usearch, frozendict, pyversity | finds near-duplicates with static embeddings; default limit 0.9; can change the limit later without a new run and show the least similar "duplicates" for checking; 1.8 million records in about 67 s | **take the idea**: the search index is unnecessary for 300 notes, and it pins model2vec below 0.12 |
| [UniSim / RETSim](https://github.com/google/unisim), Google authors | MIT | [1.0.1](https://pypi.org/project/unisim/), 2024-08-08, **archived 2025-04-03** | Python; 8.1 MB including the model; onnx, onnxruntime, pandas, usearch | small network for typos and small changes in any language | **not suitable** as a dependency (archived); strongest numbers for near-copies |
| [datasketch](https://pypi.org/project/datasketch/) | MIT | 2.1.0, 2026-12-21 | Python; numpy, scipy | MinHash and LSH for very many texts | **not suitable**: solves a size problem that does not exist here |
| [gaoya](https://crates.io/crates/gaoya), [simhash](https://crates.io/crates/simhash), [rensa](https://pypi.org/project/rensa/) | MIT | 0.2.4 (2026-11-14), 0.3.0 (2026-03-09), 0.6.0 (2026-11-30) | Rust, Rust, Python package written in Rust | MinHash, SimHash | **not suitable**, same reason |
| [NeMo Curator](https://docs.nvidia.com/nemo/curator/latest/curate-text/process-data/deduplication.md), NVIDIA | Apache-2.0 | [1.4.0](https://pypi.org/project/nemo-curator/), 2026-10-09 | Python, needs a graphics card for all duplicate steps | exact, fuzzy and semantic duplicates in training data | **not suitable**; its settings are a reference |
| [SemDeDup](https://github.com/facebookresearch/SemDeDup), Meta | CC BY-NC 4.0 | research code | Python | clusters embeddings, removes the closest | **not suitable**: license |
| [dedupe](https://pypi.org/project/dedupe/) | MIT | 3.0.3, 2024-08-15 | Python; scikit-learn and more | matches records with fields, needs training | **not suitable** for free text |
| [graspologic-native](https://github.com/graspologic-org/graspologic-native), Microsoft | MIT | [1.3.1](https://pypi.org/project/graspologic-native/), 2026-06-14 | Rust with Python package, 0.26 MB; not on crates.io | Leiden: finds groups in a graph | **optional**, only if groups of many notes are ever needed |
| [leidenalg](https://pypi.org/project/leidenalg/) | GPL-3.0 | 0.12.0, 2026-05-24 | Python | Leiden | **not suitable**: license |
| [bm25](https://crates.io/crates/bm25) / [bm25s](https://pypi.org/project/bm25s/) / [tantivy](https://crates.io/crates/tantivy) | MIT | 2.3.2 (2025-09-07) / 0.3.18 (2026-12-28) / 0.27.0 (2026-10-17) | Rust / Python with numpy / Rust | BM25; tantivy is a full search engine | possible, but the formula is about 20 lines |
| `bm25_pool` (Resource2Skill, Microsoft), already copied in `engines/learning/r2s/bm25.py` | MIT | local copy | Python, no dependencies | BM25 for skills | **copy the formula, replace the word splitter**, see below |
| [ctxlint](https://github.com/YawLabs/ctxlint), Yaw Labs | MIT | [0.31.4](https://www.npmjs.com/package/@yawlabs/ctxlint), 2026-12-24 | Node 20, no dependencies at run time | also compares Claude Code memories: at least 60% equal lines | **copy ideas**, see section 4; its duplicate check only compares notes of *different* projects ([duplicate-memory.ts](https://github.com/YawLabs/ctxlint/blob/main/src/core/checks/session/duplicate-memory.ts)) |

**Limits that worked in published tests**

| Method | Limit | Tuned on | Source |
|---|---|---|---|
| MinHash, pairs of words / triples of words | Jaccard 0.6 / 0.5 | news copies / scientific texts | [RETSim](https://arxiv.org/abs/2311.17264), appendix A.3 (paper) |
| SimHash, 64 bits | at most 10 / 6 different bits | the same | [RETSim](https://arxiv.org/abs/2311.17264) (paper) |
| multilingual-e5-base, cosine | 0.88 / 0.87 | the same | [RETSim](https://arxiv.org/abs/2311.17264) (paper) |
| RETSim, cosine | 0.89 / 0.86 | the same | [RETSim](https://arxiv.org/abs/2311.17264) (paper) |
| model trained for news copies, cosine | 0.92 | news copies | [Silcock et al.](https://arxiv.org/abs/2210.04261) (paper) |
| SemHash, static model, cosine | 0.9 | default value of the program | [SemHash](https://github.com/MinishLab/semhash) (source) |
| ctxlint, equal lines | 60% | chosen by the author | [similarity.ts](https://github.com/YawLabs/ctxlint/blob/main/src/utils/similarity.ts) (source) |

**How far without an embedding model**

- For news copies, word-based methods reached 73.7 and 75.0 (adjusted Rand index), a model trained for the task 91.5 and 93.7, and an untrained sentence model only about 70. Real copies share on average only about 30% of their word triples. The same settings on another collection found 40 times more pairs than the model — [Silcock et al.](https://arxiv.org/abs/2210.04261) (paper).
- For small typing changes in Vietnamese texts: RETSim finds the original first in 98.5% of the cases, multilingual-e5-base 94.5%, SimHash 60.9%, MinHash 58.1% — [RETSim](https://arxiv.org/abs/2311.17264) (paper).
- Inside one language BM25 is as good as multilingual-e5-small in Vietnamese passage search (90.2 against 90.9; 64.0 against 63.3), between the languages it loses more than half — [results repository](https://github.com/embeddings-benchmark/results) (raw).
- Joining two rankings: reciprocal rank fusion depends on its settings, and a weighted sum of scores does better — [Bruch et al.](https://arxiv.org/abs/2210.11934) (paper, summary read). A vendor test on English collections reports for reciprocal rank fusion 18% better ranking than BM25 alone and 1.4% better than its own learned model alone — [Elastic](https://www.elastic.co/search-labs/blog/improving-information-retrieval-elastic-stack-hybrid) (blog of a vendor, read).

**Own measurement with 42 real notes (67 KB, median 1.5 KB; 861 possible pairs; 91 pairs are joined by the authors' `[[links]]`)**

- No copies exist: highest overlap of 5-letter pieces 0.18, and none of 261 text blocks occurs twice. In a maintained memory "same subject" matters, not "same text".
- BM25 with Unicode words, `[[links]]` removed first: the three nearest of every note give 105 pairs (12% of all) and contain 40 of the 91 linked pairs. 105 random pairs would contain about 11.
- With only the words in code marks (file names, commands, identifiers): 90 pairs, 22 of the 91 linked. Such words are the same in every language, so between an English and a Vietnamese note roughly half of the signal of BM25 remains.
- Adding that second ranking with reciprocal rank fusion made it worse (33 instead of 40 linked pairs). Only strong rankings should be joined.
- "Both choose each other as nearest" gives 8 pairs; 5 of them are linked. With "among the nearest two" and "three", chaining already builds groups of 11 and 16 notes.
- Time in plain Python: 0.058 s for all pairs. The naive loop would need about 3 s for 300 notes of this size and about 18 s for 300 notes of 10 KB; in Rust or with an index it is far below that (own estimate).
- The copied `bm25_pool` is built for the same two steps as proposed here: its comment says the first step only has to bring the right entries into the pool, and a language model makes the final choice; an embedding step was removed there because nothing used it. It splits words with `[a-z0-9]+`. This turns `không được lưu tệp` into `kh, ng, c, l, u, t, p`; with `\w+` it gives the four real words. It also only scores name, applicability and tags of skills.

### Inferences

- The best cheap rule for this size: for each note take the first few neighbours by BM25 and, separately, by embedding; keep pairs that choose each other; use the union of both lists. No fixed similarity value is needed.
- Long notes should be cut at headings, and two notes should be compared by their best pair of parts. Otherwise one matching paragraph disappears in the average of a 10 KB note.
- Shared file names and commands are better used as an explanation for the reader and the model ("both mention `x.ts`") than as a ranking of their own.

### Gaps

- `[[Links]]` only stand in for "same subject"; nobody has marked by hand which of these notes should be merged.
- The measurement has no Vietnamese notes. The value for mixed notes has to be measured in the app.
- No publication was found that gives limits for collections of a few hundred short notes.

## 3. Can a small language-comparison model (NLI) find contradictions?

### Takeaway

No: the multilingual models with a free license are too large or come from unknown authors, and on short technical statements they are not reliable. Cheap clues (different numbers, versions, paths, "always" against "never") plus one precise question to a language model per pair is the better way.

### Cited Findings

**Candidates**

| Model | Provider | License | Size | Quality | Verdict |
|---|---|---|---|---|---|
| [mDeBERTa-v3-base-xnli-multilingual-nli-2mil7](https://huggingface.co/MoritzLaurer/mDeBERTa-v3-base-xnli-multilingual-nli-2mil7) | M. Laurer (research) | MIT | ONNX int8 338.7 + 16.3 MB | Vietnamese 79.3%, English 87.1%; hard cases (ANLI round 3) 49.7% (card) | **not suitable**: size |
| [multilingual-MiniLMv2-L6-mnli-xnli](https://huggingface.co/MoritzLaurer/multilingual-MiniLMv2-L6-mnli-xnli) | M. Laurer | MIT | ONNX 428.1 MB; an own int8 copy would be about 107 MB | Vietnamese 72.3% (card) | **not suitable** today; the only one that could be made small enough |
| [mmbert-small-nli](https://huggingface.co/BalaRajesh1/mmbert-small-nli) | private person | MIT | int8 copy of another person 141.5 + 34.4 MB | 77.7% on XNLI, 39.6% on hard cases (card) | **not suitable**: provider |
| [multilingual-zeroshot-small](https://huggingface.co/Horizon-Labs/multilingual-zeroshot-small) | Horizon Labs | Apache-2.0 | 268.4 MB | answers only "follows / does not follow", no "contradicts" (card) | **not suitable** |
| [ctxlint, contradictions.ts](https://github.com/YawLabs/ctxlint/blob/main/src/core/checks/contradictions.ts) | Yaw Labs | MIT | text rules, no model | nine groups of choices that exclude each other (test tool, package manager, indentation, quotes, naming and others), knows "don't" and limits such as "for Python"; English only (source) | **copy a part**: the idea and the lists |

**How reliable on short technical statements**

- Conflicts between software requirements, seven projects, model trained on the six other projects: precision / recall 67/46, 19/80, 57/45, 27/50, 44/31, 50/23 and 50/14 percent; the authors call the accuracy "suboptimal". Conflicts that need three statements together were not found — [NLI in requirements engineering](https://arxiv.org/abs/2405.05135), table XI (paper).
- Conflicting requirement pairs are clearly more similar to each other than unrelated pairs in most of the tested collections — [SR-BERT paper](https://arxiv.org/abs/2301.03709), figure 1 (paper). This supports "first similar, then check".
- Language models also miss much when they get many texts at once: the best automatic system on real contradictions in Wikipedia reaches 75.1% (AUROC) — [CLAIRE](https://arxiv.org/abs/2509.23233) (paper); a 2024 model with step-by-step reasoning reached precision 0.95 but recall 0.57 on sets of documents — [Contradiction detection in RAG](https://arxiv.org/abs/2504.00180) (paper).
- Contradictions by negation, opposite words and different numbers are the easy types — [de Marneffe et al. 2008](https://aclanthology.org/P08-1118/) (search).

### Inferences

- The tests had 13 to 34 conflicting pairs per project, partly written for the test. In a maintained memory contradictions are much rarer, so with a precision of 19 to 67% there, most alarms would be false here. A small NLI model would create work instead of removing it.
- Cheap clues that work in both languages: the same identifier, path or product name in both notes, but a different number, version, date or path next to it; a word of prohibition in only one of them (`never`, `don't`, `không`, `đừng`, `cấm`) on the same subject. They only decide the order and the wording of the question.

### Gaps

- No test of NLI models on agent notes and none on pairs with one English and one Vietnamese text was found.
- The cheap clues are own proposals; they have not been measured.

## 4. How can outdated notes be found without a model?

### Takeaway

Checking whether named files, commands and identifiers still exist is cheap, exact, backed by papers (1.3% of the references in agent instruction files are outdated) and needs no additional package. The check must know that the thing existed once; without this, almost every alarm is false.

### Cited Findings

**How often, and how good is the method**

- An unchanged checker for documentation found outdated references in 23.0% of 356 repositories with agent instruction files: 230 of 18,048 confirmed references (1.27%); for `CLAUDE.md` 1.42%. In a hand check of 50 finds, 64% were right, 24% wrong, 12% unclear; the wrong ones came from too wide text patterns — [Context Rot, June 2026](https://arxiv.org/abs/2606.09090) (paper).
- The method: collect names with text patterns; search each one exactly in the source of the first version and of today; "there then, gone now" is outdated, "in neither" is noise. The authors propose exact detection plus repair by a language model — [Context Rot](https://arxiv.org/abs/2606.09090) (paper). It comes from DOCER, which found outdated references in 28.9% of the 1,000 most popular projects; of 15 projects informed, 4 confirmed, 4 called it a false alarm, 7 did not answer — [DOCER](https://arxiv.org/abs/2212.01479) (paper).
- Outdated instructions do harm: without a counter-sentence 90.1% of the agents' choices followed the outdated file; one sentence that gives the code priority raised "follows the code" from 4.2 to 91.4% — [320 runs, 2026](https://arxiv.org/abs/2610.30571) (paper, summary read). A second study with 1,608 runs disagrees in part: its main comparison was not significant and a sentence "trust the code" did not help; still, 25 of 39 changes with the outdated value failed the tests — [2612.33355](https://arxiv.org/abs/2612.33355) (paper, summary read).
- Facts that became wrong without being named are hard even for large models: best result 55.2% — [STALE](https://arxiv.org/abs/2605.06527) (paper).

**Candidates**

| Name, provider | License | Version, date | Language, dependencies | What it does | Verdict |
|---|---|---|---|---|---|
| [DOCER_tool](https://github.com/wesleytanws/DOCER_tool), W. S. Tan, University of Adelaide | MIT | last change 2023-07-10 | script with 21 text patterns | the two-version check | **copy a part**: the method; patterns are too wide |
| [ctxlint](https://github.com/YawLabs/ctxlint), Yaw Labs | MIT | [0.31.4](https://www.npmjs.com/package/@yawlabs/ctxlint), 2026-12-24, 90 releases since April | Node 20, one file, no dependencies | for Claude Code memories: missing paths, unknown commit numbers, `MEMORY.md` over 200 lines or 25 KB; for instruction files: paths, commands, renamed files from the git history | **copy a part**: little-known provider, changes fast, but the rules against false alarms are valuable |
| [agents-lint](https://github.com/giacomo/agents-lint), G. Barbalinardo | MIT | 0.7.0, 2026-09-25 | Node 18, no dependencies | paths, npm scripts, make targets, packages, old years; for Claude memories: dead index links, missing head block, wrong type | **take the idea**: one author |
| [drift](https://github.com/fiberplane/drift), Fiberplane | MIT | 0.9.1, 2026-04-17 | Zig program | ties a document to a file or function and reports when its syntax tree changes | **take the idea** for later: "note was checked against this state" |
| [lychee](https://github.com/lycheeverse/lychee) | Apache-2.0 or MIT | [0.25.0](https://crates.io/crates/lychee-lib), 2026-12-28 | Rust | checks links; `--offline` only local files | **not needed**: local links are a few lines; web links would need the network |
| [pulldown-cmark](https://crates.io/crates/pulldown-cmark), [ignore](https://crates.io/crates/ignore), [gix](https://crates.io/crates/gix), [tree-sitter](https://crates.io/crates/tree-sitter) | MIT / MIT or Unlicense / MIT or Apache-2.0 / MIT | 0.13.6 / 0.4.35 / 0.91.0 / 0.27.3 | Rust | read Markdown / walk folders like git / read git history / parse code | use as needed; tree-sitter is not needed for a first version |
| [dateparser](https://pypi.org/project/dateparser/) | BSD-3-Clause | 1.5.1, 2026-11-17 | Python | dates in words, also Vietnamese | **not needed**: a short list of words ("tomorrow", "hôm qua") plus the date format is enough |

- Rules against false alarms worth copying from ctxlint: temporary folders never count; on Windows `/c/Users/x` is read as `C:/Users/x`; `~` is expanded — [stale-memory.ts](https://github.com/YawLabs/ctxlint/blob/main/src/core/checks/session/stale-memory.ts) (source). A hex text only counts as a commit if a word such as "commit" or "landed in" stands before it; shortened clones and other repositories stay silent; one git call takes 20 to 80 ms on Windows — [unresolvable-sha.ts](https://github.com/YawLabs/ctxlint/blob/main/src/core/checks/session/unresolvable-sha.ts) (source).

**Own measurement with the 42 real notes and their project (1,279 files, 11.8 MB of text)**

- 333 references stand in code marks. A plain "exists or not" check reports 28 of them as missing; a look at each showed that nearly all are web addresses, names of other programs, folders outside the project, names without file ending, or old names kept on purpose.
- With four simple filters (skip web routes that start with `/`; skip package names; skip paths whose first folder is unknown in the project; accept a missing file ending) the 122 path-like references split into 109 that exist, 11 that are skipped, and **2 that are left to look at**: one is really outdated (`packages/service/places.ts` in the note `apps-page-decisions.md`), one is a general file name (`bunfig.toml`).
- Time in Python: 0.02 s for walking the folders, 0.8 s for reading all text, 0.01 s for the notes.
- The project is not under git, so the check "existed before" is impossible there from the history.
- Format checks of all notes (index complete, head block, invisible characters, Unicode form, size) took 0.015 s and found nothing wrong.

### Inferences

- Where there is no git history, the app should remember by itself which references it has already seen working (a small file with note, reference, date). "Worked at the last check, gone now" is then the same exact signal. For a reference that never worked, stay silent or show it only on request.
- For a renamed file the same name in another folder is the best hint for the repair. In the example above two files called `places.ts` exist elsewhere; the language model gets one line of the note and these candidates.
- Version numbers can be compared exactly only when the note names the package in the same line and the project has a lock file.

### Gaps

- Precision of the filters is measured on one project only, with one real find.
- No paper was found that measures outdated references in automatically written memories; the numbers above are for instruction files and documentation.

## 5. Is there a way to shorten notes without a large model that people can still read?

### Takeaway

No: LLMLingua and similar tools delete words for machines, need PyTorch and large models, and their result is not meant for people. Finding too long notes needs only a counter; the shortening itself stays a small task for a language model, with the old text kept.

### Cited Findings

| Name, provider | License | Version, date | Size and dependencies | What it does | Verdict |
|---|---|---|---|---|---|
| [LLMLingua / LLMLingua-2](https://github.com/microsoft/LLMLingua), Microsoft | code MIT; weights [Apache-2.0](https://huggingface.co/microsoft/llmlingua-2-bert-base-multilingual-cased-meetingbank) or [MIT](https://huggingface.co/microsoft/llmlingua-2-xlm-roberta-large-meetingbank) | [0.2.2](https://pypi.org/project/llmlingua/), 2024-04-09 | PyTorch, transformers, accelerate; weights 709 or 2,236 MB; no official ONNX file | removes words that a model does not need | **not suitable**: size, PyTorch, unreadable result |
| [sumy](https://pypi.org/project/sumy/) | Apache-2.0 | 0.15.2, 2026-12-22 | Python, nltk | picks the most central sentences | **not suitable**: Vietnamese is not documented, and picking sentences can drop the one important exception |
| [yake](https://pypi.org/project/yake/) | LGPL/GPL | 0.7.3, 2026-02-09 | Python | key words | **not suitable**: license |

- The authors say it themselves: language models understand the compressed prompts "even if it might be challenging for humans" — [LLMLingua](https://arxiv.org/abs/2310.05736) (paper); natural language contains redundancy "that may be useful for human understanding" — [LLMLingua-2](https://arxiv.org/abs/2403.12968) (paper).
- What can be found without a model: index over 200 lines or 25 KB, because the rest is not loaded — implemented in [ctxlint](https://github.com/YawLabs/ctxlint/blob/main/src/core/checks/session/memory-index-overflow.ts) (source); text that repeats what the project files already say — [ctxlint, redundancy.ts](https://github.com/YawLabs/ctxlint/blob/main/src/core/checks/redundancy.ts) (source).

### Inferences

- Useful counters: bytes and lines per note against the median of the project, length of the index line, number of headings (a note with many subjects is a candidate for splitting), blocks that occur twice. Splitting at headings and removing exact repeats are safe without a model; everything else needs one.
- After a language model has shortened a note, a check without a model can protect facts: every path, number, version, date, command and `[[link]]` of the old text must be in the new text or be listed as removed on purpose.

### Gaps

- No study was found that lets people judge text compressed by such tools.
- The check "all facts still there" is an own proposal without measurement.

## 6. Secrets, personal data and planted instructions: what runs offline and light?

### Takeaway

Copy the open rules of gitleaks (MIT, 222 rules) into Rust: all patterns run in Rust's `regex` and gave no false alarm in 42 real notes, but Vietnamese wording has to be added by hand. Invisible characters are found with a short list; models for planted instructions are optional, because only their makers have tested them.

### Cited Findings

**Candidates for secrets**

| Name, provider | License | Version, date | Language, size | Verdict and reason |
|---|---|---|---|---|
| [gitleaks](https://github.com/gitleaks/gitleaks) | MIT | 8.30.1, 2026-03-21 | Go; rule file 98 KB, 222 rules | **copy a part**: the rule file. The README says it is "feature complete" and only gets security fixes |
| [Betterleaks](https://github.com/betterleaks/betterleaks), successor by the same author | MIT | 2.0.3, 2026-12-16 | Go; rule file 1.06 MB, 520 rules | **second source**: 471 rules contain small programs in an own filter language, 305 contain code that tests a found secret at its provider over the network. That part must never be used |
| [Kingfisher](https://github.com/mongodb/kingfisher), MongoDB | program Apache-2.0; rule package "Apache-2.0 AND MIT AND CC-BY-SA-4.0" | scanner 6.0.1, 2026-12-22 | Rust with a native library; program 16 to 23 MB | **not suitable**: license of one part, native build |
| [detect-secrets](https://pypi.org/project/detect-secrets/), Yelp | Apache-2.0 | 1.5.0, 2024-05-06 | Python | **not suitable**: last release 2024 |
| [secretlint](https://github.com/secretlint/secretlint) | MIT | 15.5.0, 2026-12-28 | Node 22 | **not needed**: requires Node 22 or its own program file for work that a rule file does as well |
| [ripsecrets](https://crates.io/crates/ripsecrets) | MIT | 0.1.11, 2025-05-27 | Rust | few rules; idea only |

- Own test with ripgrep 16, which uses Rust's `regex`: all 221 patterns of gitleaks and all 519 of Betterleaks are accepted. Three gitleaks patterns (`generic-api-key`, `pypi-upload-token`, `vault-batch-token`) need more than the default size limit of 10 MB. 130 gitleaks rules also need a minimum randomness (entropy) and 9 have exceptions; both must be copied too (own reading of [gitleaks.toml](https://github.com/gitleaks/gitleaks/blob/master/config/gitleaks.toml)).
- Own test with made-up values: tokens of GitHub, AWS, Anthropic, Slack and npm, a private key and `password = "..."` were found. **Not found**: `mật khẩu: ...` (Vietnamese for password) and short passwords such as `password: hunter2`.
- Own test in the 42 notes: no hit, so no false alarm.

**Personal data**

- [Presidio](https://github.com/microsoft/presidio), Microsoft, MIT, [2.2.366](https://pypi.org/project/presidio-analyzer/) of 2026-10-27: Python with spaCy; recognizers and models are set up for English by default — [languages page](https://github.com/microsoft/presidio/blob/main/docs/analyzer/languages.md) (source). No entry for Vietnam was found in its list of entities, and spaCy offers no trained Vietnamese model — [languages.json](https://github.com/explosion/spaCy/blob/master/website/meta/languages.json) (source). Verdict: **take the idea** (pattern plus words around it plus check digit).
- [openai/privacy-filter](https://huggingface.co/openai/privacy-filter), Apache-2.0, 2026-04-17: smallest ONNX file 809 MB (card). Verdict: **not suitable**: size.

**Planted instructions**

| Model | License | Size | Languages, quality | Verdict |
|---|---|---|---|---|
| [Wolf Defender Edge](https://huggingface.co/patronus-studio/wolf-defender-prompt-injection-edge) (Patronus Studio) | Apache-2.0 | ONNX 58 to 64 MB + 15.3 MB | "multilingual", mainly tested in English and German; own numbers: finds 95.3% with 0.8% false alarms; about 180 ms per 256 tokens on an Apple M1; int8 unreliable on x86 processors without VNNI (card) | **optional, later**: the only one with a fitting size; Vietnamese not shown |
| [prompt-injection-guard-small](https://huggingface.co/Horizon-Labs/prompt-injection-guard-small) (Horizon Labs) | Apache-2.0 | 268.4 MB | 30 languages (card) | too large |
| [deberta-v3-base-prompt-injection-v2](https://huggingface.co/protectai/deberta-v3-base-prompt-injection-v2) (ProtectAI) | Apache-2.0 | 738.6 MB | English only; false alarms on system prompts (card) | not suitable |
| [Llama Prompt Guard 2](https://huggingface.co/meta-llama/Llama-Prompt-Guard-2-22M) (Meta) | Llama license, access on request | – | – | not suitable: license |

- Rules alone catch little: for harmful skills the rules of Cisco's scanner found 7.7% at 4.0% false alarms — [skill-scanner README](https://github.com/cisco-ai-defense/skill-scanner) (source).
- Instructions hidden with invisible Unicode characters in rule files of coding tools were shown in March 2025 — [The Hacker News on Pillar Security](https://thehackernews.com/2025/03/new-rules-file-backdoor-attack-lets.html) (search, news text). OWASP lists poisoned memory as its own risk — [ASI06](https://genai.owasp.org/agentic-applications-2026/asi06-memory-context-poisoning/) (search).

### Inferences

- Search order for one note: key words first, then the pattern, then randomness. With 5 of 222 rules having a key word in the notes, the work is a few milliseconds.
- Own rules to add: `mật khẩu`, `mã bí mật`, `khóa API`, `khoá API` followed by a value; and shorter passwords as a weak hint only.
- Never print a found secret, in the log or to a model: show the kind and the first few characters. A note with a secret must not be sent to a language model before the person has decided.
- Characters to report: zero-width characters, direction marks, the Unicode "tag" block and the soft hyphen. They have no place in English or Vietnamese notes.

### Gaps

- No independent test of the small models for planted instructions with Vietnamese text was found.
- The card of Prompt Guard 2 is locked and could not be read.
- The rate of missed secrets in notes was not measured; only ten made-up examples were tried.

## 7. Recommended combination: what it is and what it costs

### Takeaway

Exact checks in Rust, then BM25 with proper Vietnamese word splitting, then `blink-multilingual-64M-int8` through `model2vec-rs` for projects whose notes are in two languages or phrased very differently: 75.6 MB download for the model and nothing else, about 100 to 200 MB of memory for one or two seconds (estimate). The language model then gets single pairs, or one changed note with its three nearest, about 1,000 to 2,000 tokens per task.

### Cited Findings

**The stages**

| Stage | What it finds | Taken from | Download | Memory while running | Time |
|---|---|---|---|---|---|
| 0a. Form and size | broken index lines, dead `[[links]]`, missing head block, index over 200 lines / 25 KB, too long notes, relative dates, invisible characters | own Rust code; checks as in [ctxlint](https://github.com/YawLabs/ctxlint) and [agents-lint](https://github.com/giacomo/agents-lint) | 0 | a few MB | 0.015 s for 42 notes in Python (own) |
| 0b. Outdated references | named files, commands, identifiers that are gone | own Rust code after the method of [DOCER](https://arxiv.org/abs/2212.01479) and [Context Rot](https://arxiv.org/abs/2606.09090), four filters, own memory of "worked before" | 0 | some tens of MB for the word list of the project (estimate) | 0.9 s for 1,279 files in Python (own); less in Rust |
| 0c. Secrets | keys, tokens, passwords | rule file of [gitleaks](https://github.com/gitleaks/gitleaks) (MIT) in Rust's `regex`, plus own Vietnamese rules | 0.1 MB | some MB; three patterns need a higher limit | milliseconds (estimate) |
| 1. Same words | notes on the same subject in the same language, copies | BM25 formula of the existing copy, with NFC and `\w+`, over the whole note | 0 | a few MB | 0.06 s for 42 notes in Python (own); under 1 s for 300 notes of 10 KB in Rust (estimate) |
| 2. Same meaning | English-Vietnamese pairs, other wording | [blink-multilingual-64M-int8](https://huggingface.co/minishlab/blink-multilingual-64M-int8) with [model2vec-rs](https://github.com/MinishLab/model2vec-rs), without default features, with `fancy-regex` and `local-only` | 75.6 MB (the word list packs to about 2 MB) | 64 MB table plus word list, about 100 to 200 MB (estimate) | loading some 0.1 s, 3 MB of notes well under 1 s (estimate from published speed) |
| 3. Choice of tasks | few small groups | own code: pairs that choose each other, from both lists | 0 | – | – |

- All parts have MIT or Apache-2.0 licenses, need no server, no key and no database. The vectors of 300 long notes (about 1,500 parts) fill 0.4 MB as int8 and can be thrown away and rebuilt at any time (own arithmetic).
- The app's memory program already uses `regex` and `unicode-normalization` and already keeps the earlier version of every changed note for undo (30 days, at most 300 changes; read in `engines/memory/src/kept.rs`), so stages 0 and 1 add no new package and stay reversible.

**What the language model gets (own measurement with the 42 notes; 4 characters counted as one token)**

| Way of asking | Tasks | Tokens to read in total | Largest task |
|---|---|---|---|
| everything at once | 1 | about 16,800 | 16,800 |
| every pair from the three nearest of each note | 105 | about **98,000** | small |
| pairs that choose each other as nearest | 8 | about 8,100 | 1,460 |
| one changed note with its three nearest | 1 per change | about 2,050 | – |

- So the obvious way, sending all candidate pairs, costs six times more than sending everything. The gain comes from choosing few pairs and from working only on changed notes. For 300 notes of 10 KB "everything" would be about 750,000 tokens; there the preselection is indispensable (own arithmetic).

**Reasons for this choice**

- Without a model, English-Vietnamese pairs are mostly missed (34.9 and 37.1 for BM25 against 67.6 and 72.0 for blink); with only the model, Vietnamese-Vietnamese gets worse (81.2 against 90.2) — [results repository](https://github.com/embeddings-benchmark/results) (raw).
- The step up costs double: `multilingual-e5-small` brings 75.5 and 82.2 between the languages, but needs 135.4 MB plus about 17 MB for the runtime, 7 to 13 s for the largest case on a fast desktop (own estimate from [226 texts per second](https://arxiv.org/html/2607.25180v1)), and an own test on Apple computers.

### Inferences

**Order of work**

1. Stage 0 gives finished findings with proof ("this path is gone, this file has the same name"). Many need no language model, only a yes from the person.
2. For each changed note, take its three nearest from BM25 and, if the model is there, its three nearest by meaning (with both lists up to about 3,500 tokens instead of 2,050). Ask one question with a fixed set of answers: same / merge / contradicts (which line against which) / replaced by the newer one / unrelated.
3. For a first full pass, begin with the pairs that choose each other. Never chain pairs into groups of more than about four notes.
4. After each proposed change check without a model that all paths, numbers, dates, commands and links are still there, and show the difference for approval.

**When to load the model at all**

- Notes in Vietnamese can be recognized by their letters (đ, ơ, ư and the tone marks). If all notes are in one language, stages 0 and 1 are enough at first. The 75.6 MB then need not be in the installer; they can be fetched once, on request, and checked with a hash.

**Left out on purpose**: NLI models (section 3), LLMLingua (section 5), Presidio (section 6), graph libraries and vector databases (section 2), models for planted instructions (section 6, possible later).

**If "well-known provider" is read strictly**: Minish is a two-person team, though Firefox uses one of its static models on Linux (section 1). Then take `static-similarity-mrl-multilingual-v1` (Hugging Face) for the light way or `multilingual-e5-small` (Microsoft authors) for the better one. The rest of the combination stays the same, because the stages only exchange lists of neighbours.

**Test before building**: 40 to 60 marked pairs from real notes, half of them English-Vietnamese; compare BM25, blink, both together and multilingual-e5-small by "is the right note among the first three"; measure working memory and time on Windows and on an Apple computer.

### Gaps

- Memory and time of stage 2 are estimates; nothing was installed or run.
- The quality of the whole combination on mixed English-Vietnamese notes is unknown until the test above is done.
- Codex keeps its memories in a generated notebook, and that folder does not exist on this computer. Whether stages 1 and 2 should cut it at headings or at entries was not tested.
