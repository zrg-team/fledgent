"""Check simple ID, source, translation CSV tables without rewriting them."""

import argparse
from collections import Counter
import csv
import json
import re
import sys

TOKEN = re.compile(r"\{[\w.]+\}|%(?:\d+\$)?[sdif]|\\[nrt]")


def inspect(stream):
    reader = csv.reader(stream, strict=True)
    header = next(reader, [])
    if len(header) < 3 or len(set(header)) != len(header) or not all(h.strip() for h in header):
        raise ValueError("Expected unique headers for ID, source and one or more targets")
    seen = set()
    count = 0
    for count, row in enumerate(reader, 1):
        if len(row) != len(header):
            raise ValueError(f"Record {count} has {len(row)} columns instead of {len(header)}")
        key, source, *targets = row
        if not key.strip() or key in seen:
            yield [count, key, header[0], "duplicate or empty ID"]
        seen.add(key)
        if not source.strip():
            yield [count, key, header[1], "empty source"]
            continue
        wanted = Counter(TOKEN.findall(source))
        for locale, target in zip(header[2:], targets):
            if not target.strip():
                yield [count, key, locale, "empty translation"]
                continue
            found = Counter(TOKEN.findall(target))
            if found != wanted:
                yield [count, key, locale, {"missing": wanted - found, "extra": found - wanted}]
    if not count:
        raise ValueError("No translation records")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("table")
    args = parser.parse_args()
    try:
        with open(args.table, encoding="utf-8-sig", newline="") as stream:
            issues = list(inspect(stream))
    except (OSError, ValueError, csv.Error) as err:
        parser.error(str(err))
    print(json.dumps(issues, ensure_ascii=True, indent=2))
    return int(bool(issues))


if __name__ == "__main__":
    sys.exit(main())
