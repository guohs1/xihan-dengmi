"""Protect private evaluation faces without publishing their text or answers."""
import hashlib
import json
from pathlib import Path
import re
import sys
import unicodedata

ROOT = Path(__file__).resolve().parent


def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf8"))


def fingerprint(face):
    clean = "".join(c for c in unicodedata.normalize("NFKC", face)
                    if not c.isspace() and unicodedata.category(c)[0] not in "PZ")
    return hashlib.sha256(clean.encode()).hexdigest()


LOCK = read("learn/holdout.json")


def guard(face):
    if fingerprint(face) in LOCK:
        raise ValueError("命中隔离集，不得进入语料、题库或检索。")


def scan(obj):
    if isinstance(obj, dict):
        for key, value in obj.items():
            if key in ("face", "clue", "question", "riddle") and isinstance(value, str):
                guard(value)
            else:
                scan(value)
    elif isinstance(obj, list):
        for value in obj:
            scan(value)


def check(partial=False):
    if len(LOCK) < 150 or not all(re.fullmatch("[a-f0-9]{64}", h)
                                  for pair in LOCK.items() for h in pair):
        raise ValueError("隔离清单不完整")
    js = (ROOT / "data.js").read_text(encoding="utf8")
    scan(json.loads(js[js.index("{"):].strip().rstrip(";")))
    for name in ("learn/corpus.json", "data/learning.json", "data/extra.json"):
        scan(read(name))
    meta = read("data/meta.json")
    for kind in ("riddles", "xiehouyu"):
        count = 0
        paths = set((ROOT / "data").glob(kind + "-*.json"))
        paths.update(ROOT / "data" / n for n in meta["shards"][kind])
        for path in paths:
            if partial and not path.exists():
                continue
            for row in read(path)["items"]:
                guard(row[0])
                count += 1
        if not partial and count != meta["counts"][kind]:
            raise ValueError("分片数量异常")
        print(kind, count)
    print("protected", len(LOCK), "partial" if partial else "full")


if __name__ == "__main__":
    check("--partial" in sys.argv)
