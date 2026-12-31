# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy", "onnxruntime", "tokenizers<1"]
# ///
"""Would a search by meaning find more? The same notes and questions, with a model on this computer.

    uv run evals/memory-search/vectors.py granite

The app has no vectors. This shows what they would add, and what the search in the app could reach. The
model comes from Hugging Face once, about 130 MB, into evals/memory-search/target.
"""
import argparse
import json
import re
import sqlite3
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
import onnxruntime
from tokenizers import Tokenizer

HERE = Path(__file__).parent
# Each with the files of one commit, how the numbers of a text become one row, and what stands before
# a question and before a note.
MODELS = {
    "granite": {
        "from": "ibm-granite/granite-embedding-97m-multilingual-r2",
        "commit": "d0638e6c9b1f30388df3fd3187951b547c422883",
        "file": "onnx/model_quint8_avx2.onnx",
        "first": True,
        "before": ("", ""),
    },
    "bekko": {
        "from": "hotchpotch/bekko-embedding-v1-a8m",
        "commit": "c721113d59a1d91b447450324f51c4b3332c924a",
        "file": "onnx/model.onnx",
        "first": False,
        "before": ("", ""),
    },
    "e5": {
        "from": "intfloat/multilingual-e5-small",
        "commit": "614241f622f53c4eeff9890bdc4f31cfecc418b3",
        "file": "onnx/model_qint8_avx512_vnni.onnx",
        "first": False,
        "before": ("query: ", "passage: "),
    },
}
# Words that say nothing about what somebody looks for.
STOP = set(
    "a an the i to of in on for with is are do does did can may should what which who why how it we my"
    " our and or not at by from be has have".split()
)


class Model:
    def __init__(self, name: str):
        self.how = MODELS[name]
        folder = HERE / "target" / name
        folder.mkdir(parents=True, exist_ok=True)
        for file, to in ((self.how["file"], "model.onnx"), ("tokenizer.json", "tokenizer.json")):
            if not (folder / to).exists():
                address = f"https://huggingface.co/{self.how['from']}/resolve/{self.how['commit']}/{file}"
                print("Downloads", address, file=sys.stderr)
                urllib.request.urlretrieve(address, folder / "part")
                (folder / "part").rename(folder / to)
        self.tokens = Tokenizer.from_file(str(folder / "tokenizer.json"))
        self.tokens.no_padding()
        self.tokens.enable_truncation(512)
        self.run = onnxruntime.InferenceSession(str(folder / "model.onnx"), providers=["CPUExecutionProvider"])
        self.inputs = [i.name for i in self.run.get_inputs()]

    def row(self, text: str, question: bool) -> np.ndarray:
        ids = np.array([self.tokens.encode(self.how["before"][not question] + text).ids], np.int64)
        every = {"input_ids": ids, "attention_mask": np.ones_like(ids), "token_type_ids": np.zeros_like(ids)}
        out = self.run.run(None, {name: every[name] for name in self.inputs})[0]
        if out.ndim == 3:
            out = out[:, 0] if self.how["first"] else out.mean(1)
        return (out[0] / (np.linalg.norm(out[0]) + 1e-12)).astype(np.float32)


def by_words(notes: list[dict], more: bool):
    """Any word counts, the best match first. `more` also looks at the search words of a note."""
    db = sqlite3.connect(":memory:")
    db.execute(
        "CREATE VIRTUAL TABLE n USING fts5(name UNINDEXED, title, words, body, more,"
        " tokenize='porter unicode61 remove_diacritics 2')"
    )
    rows = [
        (n["name"], n["title"], n["name"].replace("-", " "), n["text"], n["search"] if more else "")
        for n in notes
    ]
    db.executemany("INSERT INTO n VALUES (?,?,?,?,?)", rows)

    def find(text: str) -> dict[str, float]:
        words = re.findall(r"\w+", text.lower())
        words = [w for w in words if w not in STOP] or words
        match = " OR ".join(f'"{w}"*' if len(w) > 3 else f'"{w}"' for w in words)
        ask = "SELECT name, -bm25(n, 0, 3, 2, 1, 1) s FROM n WHERE n MATCH ? ORDER BY s DESC LIMIT 50"
        return dict(db.execute(ask, (match,)))

    return find


def best(scores: dict[str, float]) -> list[str]:
    return sorted(scores, key=lambda name: -scores[name])


def compare(model: Model, title: str, notes: list[dict], columns: dict[str, list[tuple[str, list[str]]]]):
    start = time.perf_counter()
    rows = np.stack([model.row(f"{n['title']}\n{n['text']}", False) for n in notes])
    each = (time.perf_counter() - start) * 1000 / len(notes)
    names = [n["name"] for n in notes]
    plain, words = by_words(notes, False), by_words(notes, True)

    def meaning(text: str) -> dict[str, float]:
        near = rows @ model.row(text, True)
        low, high = float(near.min()), float(near.max())
        return {name: (float(x) - low) / (high - low + 1e-9) for name, x in zip(names, near)}

    def both(text: str) -> dict[str, float]:
        sums, found = meaning(text), words(text)
        top = max(found.values(), default=1) or 1
        for name, score in found.items():
            sums[name] += score / top
        return sums

    print(f"\n{title}, {each:.0f} ms for the numbers of one note")
    print(" " * 28 + "".join(name.ljust(20) for name in columns))
    ways = {"any word": plain, "and search words": words, "by meaning": meaning, "search words + meaning": both}
    for way, find in ways.items():
        cells = []
        for asks in columns.values():
            found = [(best(find(text)), right) for text, right in asks]
            first, shown = (sum(bool(set(right) & set(l[:most])) for l, right in found) for most in (3, 12))
            cells.append(f"{first} ({shown}) of {len(asks)}".ljust(20))
        print("  " + way.ljust(26) + "".join(cells))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("model", choices=MODELS)
    model = Model(parser.parse_args().model)
    read = lambda name: json.loads((HERE / name).read_text("utf-8"))
    few, crowd, questions = read("notes.json"), read("crowd.json"), read("questions.json")
    asked = lambda level, by: [(q[by], q["right"]) for q in questions[level]]
    columns = {
        "easy": asked("easy", "typed"),
        "hard": asked("hard", "typed"),
        "hard, by an agent": asked("hard", "agent"),
    }
    print("Is the right note among the first 3? In brackets: among the first 12.")
    compare(model, "48 notes", few, columns)
    compare(model, "648 notes", few + crowd, columns)
    if (HERE / "private/own.json").exists():
        own = read("private/own.json")
        notes = []
        for file in sorted(Path(own["notes"]).glob("*.md")):
            text = file.read_text("utf-8", "replace").replace("\r", "")
            head = re.match(r"---\n(.*?)\n---\n?(.*)", text, re.S)
            if file.name != "MEMORY.md" and head:
                said = lambda key: (re.search(rf"^{key}:\s*(.+)$", head[1], re.M) or ["", ""])[1].strip("\"' ")
                name = said("name") or file.stem
                more = said("search") or own["search"].get(name, "")
                notes.append({"name": name, "title": said("description"), "text": head[2].strip(), "search": more})
        columns = {
            "hard": [(q["typed"], q["right"]) for q in own["questions"]],
            "hard, by an agent": [(q["agent"], q["right"]) for q in own["questions"]],
        }
        compare(model, f"{len(notes)} own notes", notes, columns)


main()
