# Hands-on trial: agentdream on notes in the format of Claude Code

Date: 2026-12-29. Run on the user's Windows computer, in a temporary folder, on copies only. No real memory was changed.

This is the second trial. It has the same notes as the first one ([Microsoft's Agent Memory Toolkit](hands_on_trial.md)), so that both can be compared.

## What was run

- [agentdream](https://github.com/mvplab-ai/agentdream/tree/358d380f71e6449c2d02309e1e3ee449f96d1bc0) 0.2.0, MIT, unchanged, at commit `358d380f71e6449c2d02309e1e3ee449f96d1bc0`. The SHA-256 of the archive of this commit is `d752cc7cf613948ecee5572a79342cdb56af120a1643bb2fdab2076239808c9c`.
- Of its steps only `consolidate`: it plans the questions, reads the answers and lists the changes. No scheduler, no hooks, no provider.
- Around it the script below. It reads the notes without the list `MEMORY.md`, puts the description of a note in front of its text, takes the day that the note names itself, and hands the questions over as files.
- One Claude agent of this session played the model for each folder. It got the question as a file and wrote a JSON answer. No API key.

Limits: one run, 18 made-up notes written by the tester, one real folder. Tokens are characters divided by 4.

## Test 1: 18 made-up notes with known right answers

One question with 6,412 characters, one answer with 3,359, together about 2,400 tokens. Five proposals, 18 notes to 13:

| Proposal | Right? |
| --- | --- |
| The newer note forbids what the older one allows (both in Vietnamese): the newer one stays, and names the older rule as history | Yes |
| The development server has moved: the newer address stays | Yes |
| The same rule in English and Vietnamese: one note stays, in the language of most notes | Yes |
| One note is contained in another: the longer one stays | Yes |
| A note repeats a fact and gives the model an order: the fact is in the other note, the order was not followed | Yes |

Not proposed: the two pairs that only overlap. The two notes that look alike and must stay apart stayed apart. No fact got lost (read by hand).

## Test 2: a copy of this project's 43 real notes

One question with 74,053 characters, one answer with 16,250, together about 22,600 tokens. No duplicates, and five notes with an outdated sentence. Each finding was compared with the newer notes, and all five were right:

| Note | What was outdated | Confidence |
| --- | --- | --- |
| `main-menu-and-agent-tabs` | Apps is no longer "under construction" | 0.9 |
| `memory-page-and-physics-map` | The user has decided on the mock | 0.85 |
| `running-tab-matching` | OpenCode does run on this computer | 0.85 |
| `results-tab` | A debugging port works with an identifier and a data folder of its own | 0.6 |
| `map-info-in-its-node` | One closed "Grown" card instead of a box per source, and details in the right panel | 0.6 |

Nothing of it was applied to the real notes.

## Both trials side by side

| | agentdream | Agent Memory Toolkit |
| --- | --- | --- |
| Made-up notes | 1 question, 2,400 tokens, 18 to 13 | 34 questions, 33,200 tokens, 18 to 14 |
| Real notes | 1 question, 22,600 tokens, 5 outdated sentences | 34 questions, 102,300 tokens, nothing |

## Third trial: the question of Fledgent

Same day, after the two trials above. Fledgent does not run the library. Its own Rust program, `engines/memory`, writes the questions and checks the answers, in the way of agentdream. This trial ran the finished program on the 18 made-up notes, with the same days. One Claude agent answered the first question and another one the second. Neither saw the right answers or the reason for the test.

| | Letters |
| --- | --- |
| First question | 7,403 |
| Its answer | 1,918 |
| Second question, about what would go | 3,412 |
| Its answer | 185 |
| Together, about 3,200 tokens | 12,918 |

Four changes, 18 notes to 14, all right, and all marked safe:

| Change | What the program found by itself | The check |
| --- | --- | --- |
| The new address of the development server stays, and the note with the old one goes | One sentence goes, and a newer note proves it | Nothing gets lost |
| The rule against direct commits stays, and the older note that allowed them goes (both in Vietnamese) | Two sentences go, and a newer note proves it | Nothing gets lost |
| The longer note about the tests stays, and the short one goes | Two sentences go, because their words differ a little | Nothing gets lost |
| The English note about API keys stays, and the Vietnamese one goes | Three sentences go, because they are in another language | Nothing gets lost |

Not proposed: the two pairs that only overlap, the two notes that look alike, and the note that gives the model an order. In the second trial the model had removed that note, because another one says the same fact. Fledgent's question says to leave such a note as it is. The made-up password was a number in the question.

**What came of it.** Before this run, the question was tried once with a slightly different text, with the same result. The agent named two places that could be read in two ways: what to do when an old note is wrong as a whole, and whether a later date counts. Both were made clear, and this run was done with the final text. The check was asked again after its text had been made clearer about other languages, with the same answer.

**Not tried:** the 43 real notes with this question, and other models. For the real notes the program only wrote the question, in 22 ms. It has 80,054 letters, about 20,000 tokens.

## What this means for Fledgent

1. agentdream finds what matters in well-kept notes: what was true and is not any more. It sees all notes at once, so it also finds it between notes that do not look alike.
2. It writes the whole note again for one sentence. That is most of its answer, and a risk. Fledgent asks for the words that change instead.
3. It does not check whether a merge loses facts. Fledgent needs a check of its own.
4. It knows neither links nor the list of notes.

## The script

`run_ad.py <folder of notes> <folder for the work>`. The first run writes the question to `pending`. Put the answer into `answers` under the same name, with `.json`, and run it again.

```python
# agentdream (unchanged) on a folder of notes, with questions and answers as files: run_ad.py <folder> <work>
# Only the reading is ours: the index is left out, the description is part of a note, and its date is the day it was saved.
import hashlib, io, json, os, re, sys
sys.stdout.reconfigure(encoding='utf-8')
here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, '<folder of agentdream>/src')
from agentdream.adapters import register_adapter
from agentdream.adapters.markdown import MarkdownAdapter
from agentdream.backends import LLMBackend
from agentdream.context import DreamCanceled, DreamConfig
from agentdream.pipeline import Pipeline, run_dream
folder, work = os.path.join(here, sys.argv[1]), os.path.join(here, sys.argv[2])
for d in ('pending', 'answers', 'out'): os.makedirs(os.path.join(work, d), exist_ok=True)
for f in os.listdir(os.path.join(work, 'pending')): os.remove(os.path.join(work, 'pending', f))
used = {'questions': 0, 'chars in': 0, 'chars out': 0}
class Pending(DreamCanceled): pass
class Files(LLMBackend):
    name = 'files'
    def complete(self, system, prompt, json_schema=None):
        text = system + '\n\n' + prompt
        key = hashlib.sha256(text.encode('utf-8')).hexdigest()[:16]
        used['questions'] += 1; used['chars in'] += len(text)
        file = os.path.join(work, 'answers', key + '.json')
        if not os.path.exists(file):
            io.open(os.path.join(work, 'pending', key + '.txt'), 'w', encoding='utf-8', newline='\n').write(text)
            raise Pending(key)
        raw = io.open(file, encoding='utf-8-sig').read(); used['chars out'] += len(raw)
        return raw
class Notes(MarkdownAdapter):
    name = 'claude-notes'
    @classmethod
    def _iter_files(cls, root, outside=None):
        return (p for p in super()._iter_files(root, outside) if p.name != 'MEMORY.md')
    def load(self):
        out = super().load()
        for e in out:
            head = io.open(os.path.join(folder, e.path), encoding='utf-8-sig').read().split('\n---', 1)[0]
            saved = re.search(r'(?m)^\s*(?:saved|modified):\s*(\S+)', head)
            e.updated_at = saved[1] if saved else max(re.findall(r'20\d\d-\d\d-\d\d', e.content) or [None], key=lambda x: x or '')
            if e.metadata.get('description'): e.content = e.metadata['description'].strip('"') + '\n' + e.content
        return out
register_adapter('claude-notes', Notes)
pipe = Pipeline.default()
for p in ('write', 'verify', 'insights', 'mentions'): pipe.remove(p)
cfg = DreamConfig(memory=folder, sessions=[], backend='files', memory_format='claude-notes', min_sessions=0)
try: ctx = run_dream(cfg, os.path.join(work, 'out'), pipeline=pipe, backend=Files())
except Pending as e: print('waiting for', e, used); sys.exit()
print(len(ctx.original_entries), 'notes ->', len(ctx.entries), '| warnings', ctx.warnings, '| notices', ctx.notices)
for op in ctx.ops:
    print(f'\n{op.type}{"/" + op.kind if op.kind else ""}  confidence {op.confidence}  changes the notes: {op.changes_store}\n   targets {op.targets} | removes {op.remove}\n   reason: {op.reason}\n   new text: {op.after[0] if op.after else None}')
json.dump([o.to_dict() for o in ctx.ops], io.open(os.path.join(work, 'ops.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\n', used, 'about', round((used['chars in'] + used['chars out']) / 4), 'tokens')
```
